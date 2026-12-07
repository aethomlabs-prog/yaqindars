import type { Day, Group, Kind } from "./types";

export const fmtSum = (n: number) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so‘m";
export const fmtThousand = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)} ming` : String(n));

export function daysAgo(ms: number): number | null {
  if (!ms) return null;
  return Math.max(0, Math.floor((Date.now() - ms) / 86400000));
}

export function updatedText(ms: number): string {
  const d = daysAgo(ms);
  if (d === null) return "";
  if (d === 0) return "Yangilangan: bugun";
  if (d === 1) return "Yangilangan: kecha";
  return `Yangilangan: ${d} kun oldin`;
}

export const STALE_DAYS = 14;
export const isStale = (ms: number) => {
  const d = daysAgo(ms);
  return d !== null && d > STALE_DAYS;
};

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];

export function fmtTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function fmtDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()}-${MONTHS[d.getMonth()]}`;
}

export function fmtDayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(d) - start(today)) / 86400000);
  if (diff === 0) return "Bugun";
  if (diff === -1) return "Kecha";
  if (diff === 1) return "Ertaga";
  return `${fmtDate(ms)}, ${WEEKDAYS[d.getDay()]}`;
}

/** Chat ro‘yxatidagi vaqt: bugun — soat, hafta ichida — kun, aks holda sana. */
export function fmtListTime(ms: number): string {
  if (!ms) return "";
  const diffDays = (Date.now() - ms) / 86400000;
  if (new Date(ms).toDateString() === new Date().toDateString()) return fmtTime(ms);
  if (diffDays < 2) return "Kecha";
  if (diffDays < 7) return WEEKDAYS[new Date(ms).getDay()];
  return fmtDate(ms);
}

const JS_DAY: Record<Day, number> = { Ya: 0, Du: 1, Se: 2, Ch: 3, Pa: 4, Ju: 5, Sh: 6 };

/** Guruhning keyingi dars vaqti (sinov darsi sanasi uchun). */
export function nextLessonMs(days: Day[], time: string, from = Date.now()): number | null {
  const m = time.match(/(\d{1,2}):(\d{2})/);
  if (!days.length || !m) return null;
  const base = new Date(from);
  for (let i = 1; i <= 8; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, Number(m[1]), Number(m[2]));
    if (days.some((x) => JS_DAY[x] === d.getDay())) return d.getTime();
  }
  return null;
}

export function plural(n: number, word: string) {
  return `${n} ta ${word}`;
}

export function initials(name: string): string {
  const clean = name.replace(/^Namuna:\s*/i, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "?") + (parts[1]?.[0] || "")).toUpperCase();
}

/** +998 maska: "+998 90 123 45 67" */
export function maskPhone(input: string): string {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("998")) d = d.slice(3);
  d = d.slice(0, 9);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return "+998" + (parts.length ? " " + parts.join(" ") : " ");
}

export function normalizePhone(masked: string): string | null {
  let d = masked.replace(/\D/g, "");
  if (d.length === 9) d = "998" + d;
  return /^998\d{9}$/.test(d) ? "+" + d : null;
}

/** «250 000 so‘m dan», bepul (0 so‘m) yoki narx noma’lum bo‘lsa — «Narxini so‘rang» */
export const fmtPriceFrom = (n: number, claimed = false) =>
  n > 0 && Number.isFinite(n) ? `${fmtSum(n)} dan` : claimed ? "Bepul (0 so‘m)" : "Narxini so‘rang";
/** Guruh narxi: 0 so‘m — «Bepul (0 so‘m)» (egasi bo‘lsa), aks holda «Narxini so‘rang» */
export const fmtGroupPrice = (n: number, claimed = true) =>
  n > 0 && Number.isFinite(n) ? fmtSum(n) : claimed ? "Bepul (0 so‘m)" : "Narxini so‘rang";
/** «08:00–09:30» -> «08:00 dan 09:30 gacha» */
export function fmtTimeRange(time: string): string {
  const m = (time || "").match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
  return m ? `${m[1]} dan ${m[2]} gacha` : time;
}
/** Guruh vaqti: «Du, Ch · 08:00 dan 09:30 gacha» yoki «Vaqtini qo‘ng‘iroq qilib aniqlang» */
export const groupWhen = (g: { days: string[]; time: string }) =>
  g.days.length || g.time ? [g.days.join(", "), fmtTimeRange(g.time)].filter(Boolean).join(" · ") : "Vaqtini qo‘ng‘iroq qilib aniqlang";

/** Guruh sarlavhasi: xususiy maktab uchun guruh nomi, aks holda fan nomi */
export const groupTitle = (g: Pick<Group, "name" | "subject">) => (g.name?.trim() || g.subject || "Guruh");

/** Guruhdagi fanlar ro‘yxati (xususiy maktabda bir nechta bo‘lishi mumkin) */
export function groupSubjects(g: Pick<Group, "subject" | "subjects">): string[] {
  const list = g.subjects?.length ? g.subjects : g.subject ? [g.subject] : [];
  return [...new Set(list.map((s) => s.trim()).filter(Boolean))];
}

/** Guruhda bo‘sh joy / o‘rin bor-yo‘qligi */
export const groupHasSeats = (g: Pick<Group, "freeSeats" | "hasFreeSeats">) =>
  typeof g.hasFreeSeats === "boolean" ? g.hasFreeSeats : g.freeSeats > 0;

/** Markaz turi yorlig‘i */
export function kindLabel(kind: Kind | string | null | undefined): string {
  if (kind === "tutor") return "Repetitor";
  if (kind === "school") return "Xususiy maktab";
  return "O‘quv markazi";
}
