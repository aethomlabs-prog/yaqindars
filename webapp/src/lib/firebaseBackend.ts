/* Firebase backend. Bu modul va Firebase SDK faqat FIREBASE_CONFIG bo‘lsa (lazy) yuklanadi. */
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, type Auth } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  initializeFirestore,
  getCountFromServer,
  limit,
  getDocsFromCache,
  getDocsFromServer,
  persistentLocalCache,
  persistentMultipleTabManager,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
  type DocumentData,
  type Firestore
} from "firebase/firestore";
import { FIREBASE_CONFIG } from "../../config";
import type { AdminApi, AdminCenter, ApplyInput, Backend, Broadcast, CenterEvent, DailyStat, OwnerApi, OwnerCenter, ProfileDoc } from "./backend";
import { appSource, tashkentDate } from "./source";
import { centerChatId } from "./backend";
import { billingOf, extendUntil } from "./billing";
import { ruleBasedReply } from "./match";
import { initData, tgUser } from "./telegram";
import { WATCH_LIMIT } from "./watch";
import { isPhotoData, PHOTO_MAX } from "./image";
import { groupSubjects, groupTitle } from "./format";
import type { Application, AppStatus, Center, Chat, Child, Day, Group, Message, Review, Watch } from "./types";

const photoMem = new Map<string, { v: number; photos: string[] }>();
const PHOTO_LS_PREFIX = "yd-ph:";

function readPhotoCache(id: string, v?: number): string[] | null {
  const m = photoMem.get(id);
  if (m && (v === undefined || m.v === v)) return m.photos;
  try {
    const raw = localStorage.getItem(PHOTO_LS_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: number; photos?: unknown };
    if (v !== undefined && parsed.v !== v) return null;
    if (!Array.isArray(parsed.photos)) return null;
    const photos = parsed.photos.filter(isPhotoData);
    photoMem.set(id, { v: parsed.v ?? 0, photos });
    return photos;
  } catch {
    return null;
  }
}

function writePhotoCache(id: string, v: number, photos: string[]) {
  photoMem.set(id, { v, photos });
  try {
    localStorage.setItem(PHOTO_LS_PREFIX + id, JSON.stringify({ v, photos }));
  } catch {
    // localStorage to'lgan bo'lsa eski rasm keshlarini tozalaymiz
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith(PHOTO_LS_PREFIX)) localStorage.removeItem(k);
      }
      localStorage.setItem(PHOTO_LS_PREFIX + id, JSON.stringify({ v, photos }));
    } catch {
      /* xotira cheklangan — faqat RAM keshda qoladi */
    }
  }
}

const ms = (t: unknown): number => {
  const ts = t as Timestamp | null | undefined;
  return ts && typeof ts.toMillis === "function" ? ts.toMillis() : typeof t === "number" ? t : 0;
};
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function toCenter(id: string, d: DocumentData): Center {
  return {
    id,
    name: str(d.name, 100),
    address: str(d.address, 200),
    lat: Number(d.lat),
    lng: Number(d.lng),
    phone: str(d.phone, 20),
    amenities: Array.isArray(d.amenities) ? d.amenities.map((a: unknown) => str(a, 40)).filter(Boolean) : [],
    vip: d.vip === true,
    // Ota-onalar bahosi: kamida 3 ta bo‘lsa o‘rtacha, aks holda null («Yangi»)
    rating: (num(d.ratingCount) ?? 0) >= 3 ? Math.round(((num(d.ratingSum) ?? 0) / (num(d.ratingCount) as number)) * 10) / 10 : null,
    reviewsCount: num(d.ratingCount) ?? 0,
    description: str(d.description, 1000),
    ageFrom: num(d.ageFrom),
    ageTo: num(d.ageTo),
    photoUrl: typeof d.photoUrl === "string" && d.photoUrl.startsWith("https://") ? d.photoUrl : null,
    kind: d.kind === "tutor" ? "tutor" : d.kind === "school" ? "school" : "center",
    groups: (Array.isArray(d.groups) ? d.groups : []).map((g: DocumentData): Group => {
      const subjects = Array.isArray(g.subjects) ? g.subjects.map((s: unknown) => str(s, 40)).filter(Boolean) : undefined;
      const name = str(g.name, 50) || undefined;
      const hasFreeSeats = typeof g.hasFreeSeats === "boolean" ? g.hasFreeSeats : undefined;
      return {
        ...(name ? { name } : {}),
        subject: str(g.subject, 40) || subjects?.[0] || "Boshqa",
        ...(subjects?.length ? { subjects } : {}),
        days: (Array.isArray(g.days) ? g.days : []) as Day[],
        time: str(g.time, 20),
        price: Number(g.price) || 0,
        freeSeats: Number(g.freeSeats) || 0,
        ...(hasFreeSeats !== undefined ? { hasFreeSeats } : {})
      };
    }),
    teachers: (Array.isArray(d.teachers) ? d.teachers : []).slice(0, 12).map((t: DocumentData) => ({
      name: str(t.name, 60),
      subject: str(t.subject, 40),
      experience: num(t.experience),
      about: str(t.about, 120)
    })),
    updatedMs: ms(d.updatedAt),
    claimed: d.claimed !== false,
    verified: d.verified === true,
    verifiedMs: ms(d.verifiedAt) || null,
    photoCount: Math.max(0, Math.min(PHOTO_MAX, num(d.photoCount) ?? 0)),
    freeForever: d.freeForever === true
  };
}

const STATUSES: AppStatus[] = ["new", "seen", "accepted", "rejected"];

function toApp(id: string, d: DocumentData): Application {
  return {
    id,
    centerId: str(d.centerId, 64),
    centerName: str(d.centerName, 100),
    group: str(d.group, 120),
    groupIndex: Number(d.groupIndex) || 0,
    name: str(d.name, 60),
    phone: str(d.phone, 20),
    childId: typeof d.childId === "string" ? d.childId : null,
    comment: str(d.comment, 300),
    status: STATUSES.includes(d.status) ? d.status : "new",
    createdMs: ms(d.createdAt) || Date.now(),
    trialMs: ms(d.trialAt) || null,
    visitDay: typeof d.visitDay === "string" ? d.visitDay : null
  };
}

/**
 * Telegram orqali tasdiqlash (server/Cloud Functions shart emas):
 * Mini App anonim kiradi → initData'ni tgLinks/{uid} ga yozadi → bot imzoni tekshirib "tg" claim qo'yadi.
 * Claim anonim akkauntda saqlanadi — keyingi ochilishlarda kutish yo'q.
 */
interface LinkResult {
  tg: number | null;
  /** bot ADMIN_IDS dagilarga qo‘yadigan "admin" claim'i */
  admin?: boolean;
  /** Telegram ichidamiz, lekin bot javob bermadi / xato — foydalanuvchiga ko‘rsatiladi */
  offline: boolean;
}

const ADMIN_MODE = typeof location !== "undefined" && new URLSearchParams(location.search).get("mode") === "admin";

async function linkTelegram(auth: Auth, db: Firestore): Promise<LinkResult> {
  if (!initData || !tgUser) return { tg: null, offline: false }; // brauzer yoki klaviatura tugmasi — mehmon rejimi normal
  try {
    await auth.authStateReady();
    const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    // Admin panelda tokenni yangilaymiz — "admin" claim'i keyinroq qo‘shilgan bo‘lishi mumkin
    const cached = await user.getIdTokenResult(ADMIN_MODE);
    if (cached.claims.tg === tgUser.id) return { tg: tgUser.id, offline: false, admin: cached.claims.admin === true };

    const ref = doc(db, "tgLinks", user.uid);
    await setDoc(ref, { initData, status: "pending", createdAt: serverTimestamp() });
    const ok = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (v: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        unsub();
        resolve(v);
      };
      const timer = setTimeout(() => finish(false), 10000); // bot o'chiq bo'lsa — mehmon rejimi
      const unsub = onSnapshot(
        ref,
        (snap) => {
          const st = snap.data()?.status;
          if (st === "ok" || st === "error") finish(st === "ok");
        },
        () => finish(false)
      );
    });
    if (!ok) return { tg: null, offline: true };
    const fresh = await user.getIdTokenResult(true);
    const tg = fresh.claims.tg === tgUser.id ? tgUser.id : null;
    return { tg, offline: !tg, admin: fresh.claims.admin === true };
  } catch (e) {
    console.warn("Telegram tasdiqlash ishlamadi:", e);
    return { tg: null, offline: true };
  }
}

/* Bitta Firebase ilovasi va Firestore — markazlarni Telegram tasdiqlashini kutmasdan yuklash uchun */
let _db: { app: ReturnType<typeof initializeApp>; db: Firestore } | null = null;
function getDb() {
  if (_db) return _db;
  const app = initializeApp(FIREBASE_CONFIG!);
  let db: Firestore;
  try {
    // Telefondagi kesh (IndexedDB): keyingi ochilishlarda markazlar darhol, internetsiz ham
    db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  _db = { app, db };
  return _db;
}

const centersQuery = (db: Firestore) => query(collection(db, "centers"), where("approved", "==", true));
// hidden — to‘lov 7+ kun kechikkan (ma’lumot o‘chirilmaydi, faqat xaritada ko‘rinmaydi)
const toCenters = (docs: { id: string; data: () => DocumentData }[]) =>
  docs
    .map((d) => [d.data(), d.id] as const)
    .filter(([x]) => x.hidden !== true && x.paused !== true)
    .map(([x, id]) => toCenter(id, x))
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));

/** Markazlar: avval telefondagi keshdan (bir zumda), keyin serverdan. Telegram tasdiqlashini kutmaydi. */
export async function prefetchCenters(cb: (centers: Center[], fromCache: boolean) => void): Promise<void> {
  const { db } = getDb();
  const q = centersQuery(db);
  try {
    const cached = await getDocsFromCache(q);
    if (!cached.empty) cb(toCenters(cached.docs), true);
  } catch {
    /* kesh hali yo‘q */
  }
  const fresh = await getDocsFromServer(q);
  cb(toCenters(fresh.docs), false);
}

/** Voronka va manbalar: kuniga bir marta «ilova ochildi» (qurilma), manba bo‘yicha birinchi kelish — bir marta */
function countVisit(db: Firestore) {
  const date = tashkentDate();
  // Har ochilish (jami) — admin «Ilova necha marta ochildi»
  setDoc(doc(db, "dailyStats", date), { date, launch: increment(1) }, { merge: true }).catch(() => {});
  try {
    if (localStorage.getItem("yd-open") !== date) {
      localStorage.setItem("yd-open", date);
      setDoc(doc(db, "dailyStats", date), { date, open: increment(1) }, { merge: true }).catch(() => {});
    }
    const src = appSource();
    if (src && !localStorage.getItem("yd-src-counted")) {
      localStorage.setItem("yd-src-counted", src);
      setDoc(doc(db, "sourceStats", src), { source: src, users: increment(1) }, { merge: true }).catch(() => {});
    }
  } catch {
    /* xususiy rejim — hisoblanmaydi */
  }
}

/** Ro‘yxatdan o‘tish INLINE tugmadan ochilganda (sendData ishlamaydi): ma’lumot registrations ga yoziladi,
 * bot Telegram imzosini (initData) tekshirib markazni yaratadi va natijani shu hujjatga yozadi. */
/** Ro‘yxatdan o‘tishdagi ixtiyoriy rasmlar — vaqtincha regPhotos ga; bot markazga ko‘chiradi. Id’lar qaytadi. */
export async function uploadRegPhotos(photos: string[]): Promise<string[]> {
  const list = photos.filter(isPhotoData).slice(0, PHOTO_MAX);
  if (!list.length) return [];
  const { app, db } = getDb();
  const auth = getAuth(app);
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const refs = await Promise.all(list.map((data) => addDoc(collection(db, "regPhotos"), { uid: user.uid, data, createdAt: serverTimestamp() })));
  return refs.map((r) => r.id);
}

export async function submitRegistration(payload: string): Promise<{ ok: boolean; text: string }> {
  const { app, db } = getDb();
  const auth = getAuth(app);
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  const ref = await addDoc(collection(db, "registrations"), { uid: user.uid, payload, initData, status: "pending", createdAt: serverTimestamp() });
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: { ok: boolean; text: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsub();
      resolve(v);
    };
    // Bot sekin bo‘lsa ham ma’lumot saqlangan — bot keyin qayta ishlaydi va Telegram’da yozadi
    const timer = setTimeout(() => finish({ ok: true, text: "Yuborildi — bot tez orada Telegram’da javob yozadi." }), 30000);
    const unsub = onSnapshot(
      ref,
      (s) => {
        const x = s.data();
        if (x?.status === "done" || x?.status === "error") finish({ ok: x.status === "done", text: String(x.message ?? "") });
      },
      () => finish({ ok: true, text: "Yuborildi — bot tez orada Telegram’da javob yozadi." })
    );
  });
}

export async function createFirebaseBackend(): Promise<Backend> {
  const { app, db } = getDb();
  const auth = getAuth(app);

  const [link, meta] = await Promise.all([
    linkTelegram(auth, db),
    getDoc(doc(db, "meta", "public")).then((d) => d.data() ?? null).catch(() => null)
  ]);
  // Firestore yo'llari (users/{id}, chats/{id}_...) Telegram ID bo'yicha
  const tg = link.tg;
  // Bot GROQ_API_KEY bilan ishga tushgan bo'lsa meta/public.aiEnabled = true
  const aiOn = meta?.aiEnabled === true;
  const uid: string | null = tg ? String(tg) : null;
  const authed = !!uid;
  const tgId = uid ? Number(uid) : null;
  let cachedChildren: Child[] = [];
  let cachedFavs: string[] = [];

  const need = () => {
    if (!uid) throw new Error("auth");
    return uid;
  };

  // Ta’lim beruvchi kabineti — Firestore qoidalari faqat markaz egasiga ruxsat beradi
  const owner: OwnerApi | undefined = tgId
    ? {
        watchMyCenters(cb) {
          return onSnapshot(
            query(collection(db, "centers"), where("ownerTgId", "==", tgId)),
            (s) =>
              cb(
                s.docs.map((d): OwnerCenter => {
                  const x = d.data({ serverTimestamps: "estimate" });
                  return {
                    ...toCenter(d.id, x),
                    approved: x.approved === true,
                    tariff: x.tariff === "vip" || x.tariff === "oddiy" ? x.tariff : null,
                    createdMs: ms(x.createdAt),
                    paidUntilMs: ms(x.paidUntil) || null,
                    claimedMs: ms(x.claimedAt) || null,
                    hidden: x.hidden === true,
                    paused: x.paused === true
                  };
                })
              ),
            (e) => console.warn("myCenters:", e)
          );
        },
        async saveGroups(centerId, groups) {
          await updateDoc(doc(db, "centers", centerId), {
            groups: groups.map((g) => ({
              ...(g.name ? { name: g.name.slice(0, 50) } : {}),
              subject: g.subject,
              ...(g.subjects?.length ? { subjects: g.subjects.slice(0, 20) } : {}),
              days: g.days,
              time: g.time,
              price: g.price,
              freeSeats: g.freeSeats,
              ...(typeof g.hasFreeSeats === "boolean" ? { hasFreeSeats: g.hasFreeSeats } : {})
            })),
            updatedAt: serverTimestamp()
          });
        },
        async saveTeachers(centerId, teachers) {
          await updateDoc(doc(db, "centers", centerId), {
            teachers: teachers.slice(0, 12).map((t) => ({
              name: t.name.slice(0, 60),
              subject: t.subject.slice(0, 40),
              experience: t.experience,
              about: t.about.slice(0, 120)
            })),
            updatedAt: serverTimestamp()
          });
        },
        watchCenterApplications(centerId, cb) {
          return onSnapshot(
            query(collection(db, "applications"), where("centerId", "==", centerId)),
            (s) => cb(s.docs.map((d) => toApp(d.id, d.data({ serverTimestamps: "estimate" }))).sort((a, b) => b.createdMs - a.createdMs)),
            (e) => console.warn("centerApps:", e)
          );
        },
        async setApplicationStatus(app, status, trialMs) {
          // statusBy: "web" — bot shu belgini ko‘rib ota-onaga Telegram xabarini yuboradi
          await updateDoc(doc(db, "applications", app.id), {
            status,
            statusBy: "web",
            trialAt: trialMs ? Timestamp.fromMillis(trialMs) : null
          });
        },
        async saveProfile(centerId, p) {
          await updateDoc(doc(db, "centers", centerId), {
            name: p.name.slice(0, 100),
            phone: p.phone,
            address: p.address.slice(0, 200),
            description: p.description.slice(0, 1000),
            amenities: p.amenities.slice(0, 12).map((a) => a.slice(0, 40)),
            ageFrom: p.ageFrom,
            ageTo: p.ageTo,
            lat: p.lat,
            lng: p.lng,
            updatedAt: serverTimestamp()
          });
        },
        async savePhotos(centerId, photos) {
          const list = photos.filter(isPhotoData).slice(0, PHOTO_MAX);
          // Har rasm — alohida hujjat (Firestore 1 MB chegarasi); ortiqchalari o‘chiriladi
          const batch = writeBatch(db);
          for (let i = 0; i < PHOTO_MAX; i++) {
            const ref = doc(db, "centers", centerId, "photos", String(i));
            if (i < list.length) batch.set(ref, { data: list[i], order: i });
            else batch.delete(ref);
          }
          batch.update(doc(db, "centers", centerId), { photoCount: list.length, updatedAt: serverTimestamp() });
          await batch.commit();
          writePhotoCache(centerId, Date.now(), list);
        },
        async requestQr(centerId) {
          await addDoc(collection(db, "botRequests"), { type: "qr", centerId, tgId, status: "pending", createdAt: serverTimestamp() });
        }
      }
    : undefined;

  // Admin dashboard — Firestore qoidalari "admin" claim'ini tekshiradi
  const admin: AdminApi | undefined = link.admin
    ? {
        async loadCenters() {
          const snap = await getDocs(collection(db, "centers"));
          return snap.docs.map((d): AdminCenter => {
            const x = d.data({ serverTimestamps: "estimate" });
            return {
              ...toCenter(d.id, x),
              approved: x.approved === true,
              tariff: x.tariff === "vip" || x.tariff === "oddiy" ? x.tariff : null,
              ownerTgId: typeof x.ownerTgId === "number" ? x.ownerTgId : null,
              ownerUsername: typeof x.ownerUsername === "string" ? x.ownerUsername : null,
              createdMs: ms(x.createdAt),
              paidUntilMs: ms(x.paidUntil) || null,
              claimedMs: ms(x.claimedAt) || null,
              hidden: x.hidden === true,
              paused: x.paused === true
            };
          });
        },
        async loadApplications(sinceMs) {
          const snap = await getDocs(query(collection(db, "applications"), where("createdAt", ">=", Timestamp.fromMillis(sinceMs)), orderBy("createdAt", "desc")));
          return snap.docs.map((d) => {
            const x = d.data({ serverTimestamps: "estimate" });
            return { ...toApp(d.id, x), tgUsername: typeof x.tgUsername === "string" ? x.tgUsername : null };
          });
        },
        async loadLogs(n) {
          const snap = await getDocs(query(collection(db, "logs"), orderBy("createdAt", "desc"), limit(n)));
          return snap.docs.map((d) => {
            const x = d.data({ serverTimestamps: "estimate" });
            return { id: d.id, source: str(x.source, 10), message: str(x.message, 500), screen: str(x.screen, 100), device: str(x.device, 200), createdMs: ms(x.createdAt) };
          });
        },
        async counts() {
          const day = Timestamp.fromMillis(Date.now() - 86400000);
          const [chats, waitlist, ai, botUsers] = await Promise.all([
            getCountFromServer(collection(db, "chats")).catch(() => null),
            getCountFromServer(collection(db, "waitlist")).catch(() => null),
            getCountFromServer(query(collection(db, "aiRequests"), where("createdAt", ">=", day))).catch(() => null),
            getCountFromServer(collection(db, "botUsers")).catch(() => null)
          ]);
          return { chats: chats?.data().count ?? 0, waitlist: waitlist?.data().count ?? 0, ai24h: ai?.data().count ?? 0, botUsers: botUsers?.data().count ?? 0 };
        },
        async markPaid(c, months) {
          const until = extendUntil(billingOf(c), months);
          // To‘lov qabul qilindi — yashirilgan bo‘lsa darhol xaritaga qaytadi
          await updateDoc(doc(db, "centers", c.id), { paidUntil: Timestamp.fromMillis(until), updatedAt: serverTimestamp(), ...(c.hidden ? { hidden: false } : {}) });
          return until;
        },
        async sendBroadcast(b) {
          await addDoc(collection(db, "broadcasts"), {
            text: b.text.slice(0, b.photo ? 1024 : 4096),
            audience: b.audience,
            buttonText: b.buttonText ? b.buttonText.slice(0, 40) : null,
            buttonUrl: b.buttonText && b.buttonUrl ? b.buttonUrl : null,
            photo: b.photo,
            status: "pending",
            createdBy: tgId,
            createdAt: serverTimestamp()
          });
        },
        watchBroadcasts(cb) {
          return onSnapshot(
            query(collection(db, "broadcasts"), orderBy("createdAt", "desc"), limit(10)),
            (s) =>
              cb(
                s.docs.map((d): Broadcast => {
                  const x = d.data({ serverTimestamps: "estimate" });
                  return {
                    id: d.id,
                    text: str(x.text, 300),
                    audience: x.audience === "owners" || x.audience === "me" ? x.audience : "all",
                    hasPhoto: typeof x.photo === "string",
                    status: ["pending", "sending", "done", "cancelled", "error"].includes(x.status) ? x.status : "pending",
                    total: num(x.total) ?? 0,
                    progress: num(x.progress) ?? 0,
                    sent: num(x.sent) ?? 0,
                    blocked: num(x.blocked) ?? 0,
                    failed: num(x.failed) ?? 0,
                    createdMs: ms(x.createdAt)
                  };
                })
              ),
            (e) => console.warn("broadcasts:", e)
          );
        },
        async cancelBroadcast(id) {
          await updateDoc(doc(db, "broadcasts", id), { status: "cancelled" });
        },
        async setPaused(c, on) {
          await updateDoc(doc(db, "centers", c.id), { paused: on, pausedAt: on ? serverTimestamp() : null, updatedAt: serverTimestamp() });
        },
        async setFreeForever(c, on) {
          await updateDoc(doc(db, "centers", c.id), {
            freeForever: on,
            ...(on && c.hidden ? { hidden: false } : {}),
            updatedAt: serverTimestamp()
          });
        },
        async setLocation(c, lat, lng, address) {
          await updateDoc(doc(db, "centers", c.id), {
            lat,
            lng,
            ...(address !== undefined ? { address: address.slice(0, 200) } : {}),
            updatedAt: serverTimestamp()
          });
        },
        async deleteCenter(c) {
          // Admin SDK bilan bot o'chiradi: markaz + rasmlar, arizalar, chatlar, statistika
          await addDoc(collection(db, "botRequests"), { type: "deleteCenter", centerId: c.id, tgId, status: "pending", createdAt: serverTimestamp() });
        },
        async setVerified(c, on) {
          await updateDoc(doc(db, "centers", c.id), { verified: on, verifiedAt: on ? serverTimestamp() : null, updatedAt: serverTimestamp() });
        },
        async loadDaily(sinceDate) {
          const snap = await getDocs(query(collection(db, "dailyStats"), where("date", ">=", sinceDate)));
          return snap.docs.map((d): DailyStat => {
            const x = d.data();
            return {
              date: d.id,
              open: num(x.open) ?? 0,
              launch: num(x.launch) ?? 0,
              view: num(x.view) ?? 0,
              apply: num(x.apply) ?? 0,
              accept: num(x.accept) ?? 0,
              botStart: num(x.botStart) ?? 0,
              botNew: num(x.botNew) ?? 0
            };
          });
        },
        async loadSources() {
          const snap = await getDocs(collection(db, "sourceStats"));
          return snap.docs.map((d) => ({ source: d.id, users: num(d.data().users) ?? 0, apps: num(d.data().apps) ?? 0 }));
        },
        async remindStale() {
          await addDoc(collection(db, "botRequests"), { type: "remindStale", tgId, status: "pending", createdAt: serverTimestamp() });
        },
        async addCenter(input) {
          const ref = await addDoc(collection(db, "centers"), {
            name: input.name.slice(0, 100),
            address: "Xaritada ko‘rsatilgan",
            lat: input.lat,
            lng: input.lng,
            phone: input.phone,
            amenities: [],
            description: "",
            kind: "center",
            groups: (input.subjects.length ? input.subjects : ["Boshqa"]).slice(0, 10).map((subject) => ({ subject, days: [], time: "", price: input.price, freeSeats: 0 })),
            teachers: [],
            vip: false,
            rating: null,
            approved: true,
            status: "approved",
            tariff: null,
            ownerTgId: null,
            ownerUsername: null,
            claimed: false,
            source: "admin",
            addedBy: tgId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastReminderAt: null
          });
          return ref.id;
        },
        async setCenter(c, patch) {
          await updateDoc(doc(db, "centers", c.id), {
            approved: patch.status === "approved",
            vip: patch.status === "approved" && patch.vip,
            status: patch.status,
            approvedBy: "web",
            updatedAt: serverTimestamp()
          });
        }
      }
    : undefined;

  countVisit(db);

  const backend: Backend = {
    owner,
    admin,
    mode: "firebase",
    authed,
    offline: link.offline,
    botUsername: typeof meta?.botUsername === "string" ? meta.botUsername : undefined,
    centerChatEnabled: authed,
    inlineEnabled: meta?.inlineEnabled === true,
    aiEnabled: authed && aiOn,

    async loadCenters() {
      const snap = await getDocs(centersQuery(db));
      return toCenters(snap.docs);
    },
    async loadReviews(centerId) {
      try {
        const snap = await getDocs(query(collection(db, "centers", centerId, "reviews"), orderBy("createdAt", "desc"), limit(20)));
        return snap.docs.map((d): Review => {
          const x = d.data({ serverTimestamps: "estimate" });
          return {
            id: d.id,
            author: str(x.author, 60) || "Ota-ona",
            rating: Math.max(1, Math.min(5, Number(x.rating) || 5)),
            text: str(x.text, 300),
            createdMs: ms(x.createdAt) || Date.now()
          };
        });
      } catch {
        return [];
      }
    },
    async loadPhotos(centerId, version) {
      const cached = readPhotoCache(centerId, version);
      if (cached) return cached;
      const snap = await getDocs(query(collection(db, "centers", centerId, "photos"), orderBy("order", "asc")));
      const photos = snap.docs.map((d) => d.data().data).filter(isPhotoData);
      writePhotoCache(centerId, version ?? 0, photos);
      return photos;
    },

    async submitApplication(input: ApplyInput) {
      const g = input.center.groups[input.groupIndex];
      const whenOrSubjects = g.days.length || g.time ? [g.days.join(", "), g.time].filter(Boolean).join(" · ") : groupSubjects(g).join(", ");
      const data = {
        centerId: input.center.id,
        centerName: input.center.name.slice(0, 100),
        group: [groupTitle(g), whenOrSubjects].filter(Boolean).join(" · ").slice(0, 120),
        groupIndex: input.groupIndex,
        name: input.name.slice(0, 60),
        phone: input.phone,
        childId: input.childId,
        comment: input.comment.slice(0, 300),
        ...(input.visitDay ? { visitDay: input.visitDay.slice(0, 30) } : {}),
        tgUserId: tgId,
        tgUsername: tgUser?.username ?? null,
        source: appSource(),
        createdAt: serverTimestamp(),
        notified: false,
        status: "new"
      };
      const ref = await addDoc(collection(db, "applications"), data);
      return toApp(ref.id, { ...data, createdAt: Date.now() });
    },
    watchApplications(cb) {
      if (!tgId) return () => {};
      const q = query(collection(db, "applications"), where("tgUserId", "==", tgId));
      return onSnapshot(
        q,
        (s) => cb(s.docs.map((d) => toApp(d.id, d.data({ serverTimestamps: "estimate" }))).sort((a, b) => b.createdMs - a.createdMs)),
        (e) => console.warn("applications:", e)
      );
    },
    async joinWaitlist(centerId, groupIndex) {
      need();
      await addDoc(collection(db, "waitlist"), { centerId, groupIndex, userTgId: tgId, createdAt: serverTimestamp(), notified: false });
    },
    watchWatches(cb) {
      if (!tgId) {
        cb([]);
        return () => {};
      }
      return onSnapshot(
        query(collection(db, "watches"), where("userTgId", "==", tgId)),
        (s) =>
          cb(
            s.docs
              .map((d): Watch => {
                const x = d.data({ serverTimestamps: "estimate" });
                return {
                  id: d.id,
                  subject: typeof x.subject === "string" ? x.subject : null,
                  radiusKm: num(x.radiusKm),
                  maxPrice: num(x.maxPrice),
                  days: (Array.isArray(x.days) ? x.days : []) as Day[],
                  lat: Number(x.lat),
                  lng: Number(x.lng),
                  createdMs: ms(x.createdAt)
                };
              })
              .sort((a, b) => b.createdMs - a.createdMs)
          ),
        (e) => console.warn("watches:", e)
      );
    },
    async addWatch(w) {
      need();
      const mine = await getDocs(query(collection(db, "watches"), where("userTgId", "==", tgId)));
      if (mine.size >= WATCH_LIMIT) throw new Error("limit");
      await addDoc(collection(db, "watches"), {
        userTgId: tgId,
        subject: w.subject,
        radiusKm: w.radiusKm,
        maxPrice: w.maxPrice,
        days: w.days,
        lat: w.lat,
        lng: w.lng,
        active: true,
        createdAt: serverTimestamp()
      });
    },
    async deleteWatch(id) {
      need();
      await deleteDoc(doc(db, "watches", id));
    },
    async reportCenter(center, reason, comment) {
      const u = need();
      // Bitta foydalanuvchi bitta markaz haqida kuniga bitta shikoyat (ID shuni ta’minlaydi)
      await setDoc(doc(db, "reports", `${u}_${center.id}_${tashkentDate()}`), {
        centerId: center.id,
        centerName: center.name.slice(0, 100),
        reason,
        comment: comment.slice(0, 300),
        tgId,
        status: "new",
        createdAt: serverTimestamp()
      });
    },
    async requestClaim(center) {
      const u = need();
      const ref = doc(db, "claimRequests", `${u}_${center.id}`);
      // Allaqachon yuborilgan (kutilmoqda / tasdiqlangan) — qayta yubormaymiz
      const prev = await getDoc(ref).catch(() => null);
      if (prev?.exists() && prev.data()?.status !== "rejected") return;
      await setDoc(ref, {
        centerId: center.id,
        centerName: center.name.slice(0, 100),
        tgId,
        name: (tgUser?.first_name || "").slice(0, 60),
        username: tgUser?.username ?? null,
        status: "pending",
        createdAt: serverTimestamp()
      });
    },
    track(centerId: string, ev: CenterEvent) {
      // Ko‘rish — sessiyada bir marta (yangilash/qaytish hisobni shishirmasin)
      const key = `yd-ev-${ev}-${centerId}`;
      try {
        if (ev === "views") {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, "1");
        }
      } catch {
        /* xususiy rejim */
      }
      const date = tashkentDate();
      setDoc(doc(db, "centerStats", `${centerId}_${date}`), { centerId, date, [ev]: increment(1) }, { merge: true }).catch(() => {});
      if (ev === "views") setDoc(doc(db, "dailyStats", date), { date, view: increment(1) }, { merge: true }).catch(() => {});
    },

    async loadProfile() {
      if (!uid) return null;
      const [u, kids, favs] = await Promise.all([
        getDoc(doc(db, "users", uid)),
        getDocs(collection(db, "users", uid, "children")),
        getDocs(collection(db, "users", uid, "favorites"))
      ]);
      const d = u.data() || {};
      cachedChildren = kids.docs.map((k) => {
        const x = k.data();
        return { id: k.id, name: str(x.name, 60), age: num(x.age), grade: str(x.grade, 20), interests: Array.isArray(x.interests) ? x.interests.map((i: unknown) => str(i, 30)) : [] };
      });
      cachedFavs = favs.docs.map((f) => f.id);
      const out: Partial<ProfileDoc> = { children: cachedChildren, favorites: cachedFavs };
      if (Array.isArray(d.addresses)) out.addresses = d.addresses;
      if (d.notify) out.notify = { seats: d.notify.seats !== false, reminders: d.notify.reminders !== false };
      if (d.theme) out.theme = d.theme;
      if (d.lang) out.lang = d.lang;
      return out;
    },
    async saveProfile(patch) {
      if (!uid) return;
      const userRef = doc(db, "users", uid);
      const batch = writeBatch(db);
      const userPatch: DocumentData = {};
      if (patch.addresses) userPatch.addresses = patch.addresses;
      if (patch.notify) userPatch.notify = patch.notify;
      if (patch.theme) userPatch.theme = patch.theme;
      if (patch.lang) userPatch.lang = patch.lang;
      if (Object.keys(userPatch).length) batch.set(userRef, userPatch, { merge: true });
      if (patch.children) {
        const next = new Set(patch.children.map((c) => c.id));
        cachedChildren.filter((c) => !next.has(c.id)).forEach((c) => batch.delete(doc(db, "users", uid!, "children", c.id)));
        patch.children.forEach((c) =>
          batch.set(doc(db, "users", uid!, "children", c.id), { name: c.name, age: c.age, grade: c.grade, interests: c.interests })
        );
        cachedChildren = patch.children;
      }
      if (patch.favorites) {
        const next = new Set(patch.favorites);
        const prev = new Set(cachedFavs);
        cachedFavs.filter((f) => !next.has(f)).forEach((f) => batch.delete(doc(db, "users", uid!, "favorites", f)));
        patch.favorites.filter((f) => !prev.has(f)).forEach((f) => batch.set(doc(db, "users", uid!, "favorites", f), { createdAt: serverTimestamp() }));
        cachedFavs = patch.favorites;
      }
      await batch.commit();
    },

    watchChats(cb) {
      if (!tgId) {
        cb([]);
        return () => {};
      }
      const q = query(collection(db, "chats"), where("userTgId", "==", tgId));
      return onSnapshot(
        q,
        (s) =>
          cb(
            s.docs
              .map((d): Chat => {
                const x = d.data({ serverTimestamps: "estimate" });
                return {
                  id: d.id,
                  type: "center",
                  centerId: str(x.centerId, 64),
                  title: str(x.centerName, 100) || "Markaz",
                  lastMessage: str(x.lastMessage, 200),
                  lastMs: ms(x.lastAt),
                  unread: Number(x.unreadUser) || 0
                };
              })
              .filter((c) => c.lastMessage || c.unread)
              .sort((a, b) => b.lastMs - a.lastMs)
          ),
        (e) => console.warn("chats:", e)
      );
    },
    watchMessages(chatId, cb) {
      const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt", "asc"));
      return onSnapshot(
        q,
        (s) =>
          cb(
            s.docs.map((d) => {
              const x = d.data({ serverTimestamps: "estimate" });
              const from = ["user", "center", "ai", "system"].includes(x.from) ? x.from : "system";
              return { id: d.id, from, text: str(x.text, 2000), createdMs: ms(x.createdAt) || Date.now() } as Message;
            })
          ),
        (e) => console.warn("messages:", e)
      );
    },
    async openCenterChat(center) {
      const u = need();
      const id = centerChatId(u, center.id);
      const ref = doc(db, "chats", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          type: "center",
          centerId: center.id,
          centerName: center.name.slice(0, 100),
          userTgId: tgId,
          userName: (tgUser?.first_name || "").slice(0, 60),
          userUsername: tgUser?.username ?? null,
          lastMessage: "",
          lastAt: serverTimestamp(),
          unreadUser: 0,
          unreadCenter: 0
        });
      }
      return id;
    },
    async sendMessage(chatId, text) {
      need();
      const batch = writeBatch(db);
      batch.set(doc(collection(db, "chats", chatId, "messages")), { from: "user", text: text.slice(0, 2000), createdAt: serverTimestamp(), notified: false });
      batch.update(doc(db, "chats", chatId), { lastMessage: text.slice(0, 200), lastAt: serverTimestamp(), unreadCenter: increment(1) });
      await batch.commit();
    },
    async markRead(chatId) {
      if (!uid) return;
      await updateDoc(doc(db, "chats", chatId), { unreadUser: 0 }).catch(() => {});
    },
    async deleteChat(chatId) {
      need();
      await deleteDoc(doc(db, "chats", chatId));
    },

    async logError(e) {
      await addDoc(collection(db, "logs"), { ...e, tgUserId: tgId, createdAt: serverTimestamp() });
    },

    async deleteMyData() {
      if (!uid) return "local";
      const ref = doc(db, "deleteRequests", uid);
      await setDoc(ref, { status: "pending", createdAt: serverTimestamp() });
      // Bot o‘chirib "done" qo‘yguncha kutamiz (bot o‘chiq bo‘lsa — so‘rov saqlanadi, keyin bajariladi)
      return new Promise<"done" | "pending">((resolve) => {
        const timer = setTimeout(() => {
          unsub();
          resolve("pending");
        }, 20000);
        const unsub = onSnapshot(
          ref,
          (s) => {
            if (s.data()?.status === "done") {
              clearTimeout(timer);
              unsub();
              resolve("done");
            }
          },
          () => {
            clearTimeout(timer);
            unsub();
            resolve("pending");
          }
        );
      });
    },

    async askAI(q, history, ctx) {
      // AI (Groq) bot orqali: savol aiRequests'ga yoziladi, bot javobni shu hujjatga yozadi.
      // Bot o'chiq / kalit yo'q / xato / 30 s — oddiy qidiruv (fallback).
      if (uid && aiOn) {
        try {
          const ref = await addDoc(collection(db, "aiRequests"), {
            userTgId: tgId,
            query: q.slice(0, 500),
            history: history.slice(-8).map((h) => ({ from: h.from, text: h.text.slice(0, 500) })),
            pos: { lat: ctx.pos.lat, lng: ctx.pos.lng },
            status: "pending",
            createdAt: serverTimestamp()
          });
          const res = await new Promise<{ text: string; cards: string[] } | null>((resolve) => {
            let done = false;
            const finish = (v: { text: string; cards: string[] } | null) => {
              if (done) return;
              done = true;
              clearTimeout(timer);
              unsub();
              resolve(v);
            };
            const timer = setTimeout(() => finish(null), 30000);
            const unsub = onSnapshot(
              ref,
              (snap) => {
                const d = snap.data();
                if (d?.status === "done" && typeof d.text === "string") finish({ text: d.text, cards: Array.isArray(d.cards) ? d.cards.slice(0, 3) : [] });
                else if (d?.status === "error") finish(null);
              },
              () => finish(null)
            );
          });
          if (res) return res;
        } catch (e) {
          console.warn("aiRequests:", e);
        }
      }
      return { ...ruleBasedReply(ctx.centers, q, ctx.pos), fallback: true };
    }
  };
  return backend;
}
