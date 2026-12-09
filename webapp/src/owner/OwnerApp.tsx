/* Ta’lim beruvchi kabineti (bot: «🎓 Ta’lim beruvchi» → ?mode=owner).
 * Markazlarim → statistika, arizalar (Ko‘rdim / Qabul / Rad), guruhlar (bo‘sh joy ➖/➕, narx). */
import { EmptyState, SkeletonList } from "../components/motion";
import { AlertTriangle, CalendarClock, Check, ClipboardList, Crown, EyeOff, Eye, Gift, Hourglass, Map, Minus, Pencil, Phone, Plus, Send, Trash2, Users, Wallet, X } from "lucide-react";
import { ADMIN_PHONE, ADMIN_TELEGRAM, PRICES, TRIAL_DAYS } from "../../config";
import { billingOf } from "../lib/billing";
import { useEffect, useMemo, useState } from "react";
import { LogoMark, SubjectIcon } from "../components/brand";
import { GroupSheet } from "../components/GroupSheet";
import { TeacherSheet } from "../components/TeacherSheet";
import { Avatar, Button, Chip, VipBadge } from "../components/ios/controls";
import { listItem } from "../components/ios/motion";
import { Sheet } from "../components/ios/Sheet";
import { OfflineBanner } from "../components/OfflineBanner";
import type { OwnerCenter } from "../lib/backend";
import { fmtDate, fmtDayLabel, fmtGroupPrice, fmtListTime, fmtSum, fmtTime, fmtTimeRange, groupHasSeats, groupSubjects, groupTitle, nextLessonMs } from "../lib/format";
import { haptic, inTelegram, openTelegramLink, tg, tgUser } from "../lib/telegram";
import type { Application, AppStatus, Group, Teacher } from "../lib/types";
import { useApp } from "../store/app";
import { ProfileEditSheet } from "./ProfileEditSheet";
import { SummaryCard } from "./SummaryCard";

const STATUS: Record<AppStatus, { label: string; cls: string }> = {
  new: { label: "Yangi", cls: "bg-tint text-white" },
  seen: { label: "Ko‘rildi", cls: "bg-tint/10 text-tint" },
  accepted: { label: "Qabul qilindi", cls: "bg-green-soft text-green-text" },
  rejected: { label: "Rad etildi", cls: "bg-red-soft text-red-text" }
};

function goMainApp() {
  const u = new URL(location.href);
  u.searchParams.delete("mode");
  location.replace(u.toString());
}

function Stat({ icon, value, label, tone }: { icon: React.ReactNode; value: number | string; label: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-card bg-card p-3 shadow-card">
      <div className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: `${tone}1A`, color: tone }} aria-hidden>
        {icon}
      </div>
      <div className="tnum mt-2 truncate text-title">{value}</div>
      <div className="truncate text-caption text-ink2">{label}</div>
    </div>
  );
}

function PriceSheet({ group, onSave, onClose }: { group: Group | null; onSave: (price: number) => void; onClose: () => void }) {
  const [v, setV] = useState(group ? String(group.price) : "");
  const digits = v.replace(/\D/g, "");
  const n = digits ? Math.min(10000000, Number(digits)) : -1;
  const ok = n === 0 || (n >= 10000 && n <= 10000000);
  const shown = !digits ? "" : /^0+$/.test(digits) ? "0" : digits.replace(/^0+/, "").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (
    <Sheet
      open={!!group}
      onClose={onClose}
      title="Oylik narx"
      footer={
        <Button className="w-full" disabled={!ok} onClick={() => onSave(n)}>
          Saqlash
        </Button>
      }
    >
      <div className="px-4 pb-2">
        <p className="mb-3 text-center text-subhead text-ink2">{group ? groupTitle(group) : ""} guruhi (bepul bo‘lsa 0)</p>
        <input
          autoFocus
          inputMode="numeric"
          className="tnum h-14 w-full rounded-[14px] bg-card2 px-4 text-center text-title outline-none focus:ring-2 focus:ring-tint/40"
          value={shown}
          onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 8))}
          placeholder="250 000"
          aria-label="Narx, so‘m"
        />
      </div>
    </Sheet>
  );
}

function AppCard({ a, i, onStatus }: { a: Application; i: number; onStatus: (s: AppStatus) => void }) {
  const st = STATUS[a.status];
  const [subject, ...rest] = a.group.split(" · ");
  return (
    <div {...listItem(i)} className="rounded-card bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-headline">{a.name}</div>
          <div className="tnum mt-0.5 text-footnote text-ink2">
            {subject} · {rest.join(" · ")}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-caption ${st.cls}`}>{st.label}</span>
      </div>
      {a.comment && <p className="mt-2 rounded-[10px] bg-card2 px-3 py-2 text-subhead">{a.comment}</p>}
      <div className="mt-2 flex items-center justify-between text-footnote text-ink3">
        <span>{fmtListTime(a.createdMs)}</span>
        {a.visitDay ? (
          <span className="tnum flex items-center gap-1 font-medium text-green-text">
            <CalendarClock size={14} aria-hidden /> Keladi: {a.visitDay}
          </span>
        ) : (
          a.status === "accepted" &&
          a.trialMs && (
            <span className="tnum flex items-center gap-1 text-green-text">
              <CalendarClock size={14} aria-hidden /> {fmtDayLabel(a.trialMs)}, {fmtTime(a.trialMs)}
            </span>
          )
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <a href={`tel:${a.phone}`} onClick={() => haptic.light()} className="focus-ring pressable flex h-11 flex-1 items-center justify-center gap-1.5 rounded-btn bg-tint/10 text-subhead font-semibold text-tint">
          <Phone size={17} aria-hidden /> Qo‘ng‘iroq
        </a>
        {!a.visitDay && a.status === "new" && (
          <button onClick={() => onStatus("seen")} aria-label="Ko‘rdim" className="focus-ring pressable flex h-11 w-11 items-center justify-center rounded-btn bg-fill text-ink">
            <Eye size={19} />
          </button>
        )}
        {!a.visitDay && (a.status === "new" || a.status === "seen") && (
          <>
            <button onClick={() => onStatus("rejected")} aria-label="Rad etish" className="focus-ring pressable flex h-11 w-11 items-center justify-center rounded-btn bg-red-soft text-red-text">
              <X size={20} />
            </button>
            <button onClick={() => onStatus("accepted")} className="focus-ring pressable flex h-11 flex-1 items-center justify-center gap-1.5 rounded-btn bg-[#13804F] text-subhead font-semibold text-white">
              <Check size={18} aria-hidden /> Qabul
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** «Hisobim»: tarif, obuna holati va admin orqali to‘lash */
function AccountCard({ c }: { c: OwnerCenter }) {
  const b = billingOf(c);
  const name = c.name.replace(/^Namuna:\s*/, "");
  const ask = (text: string) => {
    haptic.light();
    openTelegramLink(`https://t.me/${ADMIN_TELEGRAM}?text=${encodeURIComponent(text)}`);
  };
  const pay = () =>
    ask(`Assalomu alaykum! YaqinDars to‘lovi.
Markaz: ${name}
Tarif: ${b.tariff === "vip" ? "VIP" : "Oddiy"} — ${fmtSum(b.price)}/oy
Markaz ID: ${c.id}`);
  const upgrade = () => ask(`Assalomu alaykum! «${name}» ni VIP tarifga (${fmtSum(PRICES.vip)}/oy) o‘tkazmoqchiman.
Markaz ID: ${c.id}`);

  const S = {
    pending: { icon: <Hourglass size={16} />, cls: "bg-gold-soft text-gold-text", title: "Admin tekshiruvida", text: `Tasdiqlangach ${TRIAL_DAYS} kun bepul ishlaydi.` },
    free: { icon: <Gift size={16} />, cls: "bg-green-soft text-green-text", title: "Umrbod bepul", text: "Siz uchun platformadan foydalanish doimiy bepul." },
    trial: { icon: <Gift size={16} />, cls: "bg-green-soft text-green-text", title: `Bepul sinov oyi — ${b.days} kun qoldi`, text: `Birinchi to‘lov: ${fmtDate(b.until)} gacha` },
    active: { icon: <Check size={16} />, cls: "bg-green-soft text-green-text", title: "Faol", text: `${fmtDate(b.until)} gacha to‘langan (${b.days} kun)` },
    overdue: c.hidden
      ? { icon: <EyeOff size={16} />, cls: "bg-red-soft text-red-text", title: "Xaritadan vaqtincha yashirilgan", text: `To‘lov ${fmtDate(b.until)} da tugagan. Ma’lumotlar saqlangan — to‘lovdan keyin darhol qaytadi` }
      : { icon: <AlertTriangle size={16} />, cls: "bg-red-soft text-red-text", title: "To‘lov muddati o‘tgan", text: `${fmtDate(b.until)} da tugagan — to‘lovni amalga oshiring` }
  }[b.state];

  return (
    <div className="mx-4 mt-3 rounded-card bg-card p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-headline">
          <Wallet size={18} className="text-tint" aria-hidden /> Hisobim
        </h2>
        <span className="tnum text-subhead font-semibold">
          {b.state === "free" ? (
            "Umrbod bepul"
          ) : (
            <>
              {b.tariff === "vip" ? "VIP" : "Oddiy"} · {fmtSum(b.price)}
              <span className="font-normal text-ink2">/oy</span>
            </>
          )}
        </span>
      </div>
      <div className={`mt-3 flex items-start gap-2.5 rounded-[12px] px-3 py-2.5 ${S.cls}`}>
        <span className="mt-0.5 shrink-0" aria-hidden>
          {S.icon}
        </span>
        <span>
          <span className="block text-subhead font-semibold">{S.title}</span>
          <span className="block text-footnote">{S.text}</span>
        </span>
      </div>
      {b.state !== "pending" && b.state !== "free" && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Button kind={b.state === "overdue" ? "green" : "primary"} size="md" className="flex-1" onClick={pay}>
            <Send size={17} aria-hidden /> {b.state === "trial" ? "Oldindan to‘lash" : "To‘lash"} — admin orqali
          </Button>
          {b.tariff !== "vip" && (
            <Button kind="tinted" size="md" onClick={upgrade}>
              <Crown size={17} aria-hidden /> VIP’ga o‘tish
            </Button>
          )}
        </div>
      )}
      <p className="mt-3 text-footnote text-ink2">
        To‘lov admin orqali: Telegram{" "}
        <button className="font-semibold text-tint" onClick={() => openTelegramLink(`https://t.me/${ADMIN_TELEGRAM}`)}>
          @{ADMIN_TELEGRAM}
        </button>{" "}
        yoki{" "}
        <a className="font-semibold text-tint" href={`tel:${ADMIN_PHONE.replace(/\s/g, "")}`}>
          {ADMIN_PHONE}
        </a>
        . To‘lovdan keyin admin muddatingizni uzaytiradi.
      </p>
    </div>
  );
}

export default function OwnerApp() {
  const backend = useApp((s) => s.backend);
  const showToast = useApp((s) => s.showToast);
  const [centers, setCenters] = useState<OwnerCenter[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [tab, setTab] = useState<"apps" | "groups" | "teachers">("apps");
  const [priceIdx, setPriceIdx] = useState<number | null>(null);
  const [groupEdit, setGroupEdit] = useState<{ open: boolean; idx: number | null; key: number }>({ open: false, idx: null, key: 0 });
  const [teacherEdit, setTeacherEdit] = useState<{ open: boolean; idx: number | null; key: number }>({ open: false, idx: null, key: 0 });
  const [editKey, setEditKey] = useState(0); // >0 — tahrirlash oynasi ochiq (har ochilishda yangi holat)

  const owner = backend?.owner;
  useEffect(() => {
    if (!owner) return;
    return owner.watchMyCenters((c) => {
      setCenters(c);
      setActive((a) => a ?? c[0]?.id ?? null);
    });
  }, [owner]);

  useEffect(() => {
    if (!owner || !active) return;
    return owner.watchCenterApplications(active, setApps);
  }, [owner, active]);

  const center = centers?.find((c) => c.id === active);
  const stats = useMemo(
    () => ({
      fresh: apps.filter((a) => a.status === "new").length,
      accepted: apps.filter((a) => a.status === "accepted").length,
      seats: center?.groups.reduce((s, g) => s + (groupHasSeats(g) ? Math.max(1, g.freeSeats) : 0), 0) ?? 0
    }),
    [apps, center]
  );

  const setHasFree = async (gi: number, hasFree: boolean) => {
    if (!center || !owner) return;
    haptic.selection();
    const groups = center.groups.map((g, i) => (i === gi ? { ...g, hasFreeSeats: hasFree, freeSeats: hasFree ? 1 : 0 } : g));
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, groups } : c)));
    try {
      await owner.saveGroups(center.id, groups);
    } catch {
      showToast("Saqlanmadi. Internetni tekshiring.", "error");
    }
  };

  const saveGroup = async (gs: Group[]) => {
    if (!center || !owner) return;
    const groups = groupEdit.idx !== null
      ? center.groups.map((x, j) => (j === groupEdit.idx ? gs[0] : x))
      : [...center.groups, ...gs].slice(0, 10);
    setGroupEdit((x) => ({ ...x, open: false }));
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, groups } : c)));
    try {
      await owner.saveGroups(center.id, groups);
      showToast("Guruh saqlandi", "ok");
    } catch {
      showToast("Saqlanmadi. Internetni tekshiring.", "error");
    }
  };

  const deleteGroup = async (gi: number) => {
    if (!center || !owner) return;
    if (center.groups.length <= 1) return showToast("Kamida bitta guruh bo‘lishi kerak", "info");
    const groups = center.groups.filter((_, j) => j !== gi);
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, groups } : c)));
    try {
      await owner.saveGroups(center.id, groups);
      showToast("Guruh o‘chirildi", "ok");
    } catch {
      showToast("O‘chirilmadi. Internetni tekshiring.", "error");
    }
  };

  const saveTeacher = async (t: Teacher) => {
    if (!center || !owner) return;
    const teachers = teacherEdit.idx !== null
      ? center.teachers.map((x, j) => (j === teacherEdit.idx ? t : x))
      : [...center.teachers, t].slice(0, 12);
    setTeacherEdit((x) => ({ ...x, open: false }));
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, teachers } : c)));
    try {
      await owner.saveTeachers(center.id, teachers);
      showToast("O‘qituvchi saqlandi", "ok");
    } catch {
      showToast("Saqlanmadi. Internetni tekshiring.", "error");
    }
  };

  const deleteTeacher = async (ti: number) => {
    if (!center || !owner) return;
    const teachers = center.teachers.filter((_, j) => j !== ti);
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, teachers } : c)));
    try {
      await owner.saveTeachers(center.id, teachers);
      showToast("O‘qituvchi o‘chirildi", "ok");
    } catch {
      showToast("O‘chirilmadi. Internetni tekshiring.", "error");
    }
  };

  const setSeats = async (gi: number, delta: number) => {
    if (!center || !owner) return;
    haptic.selection();
    const groups = center.groups.map((g, i) => (i === gi ? { ...g, freeSeats: Math.max(0, Math.min(100, g.freeSeats + delta)) } : g));
    setCenters((cs) => cs!.map((c) => (c.id === center.id ? { ...c, groups } : c))); // darhol ko‘rinsin
    try {
      await owner.saveGroups(center.id, groups);
    } catch {
      showToast("Saqlanmadi. Internetni tekshiring.", "error");
    }
  };

  const setPrice = async (price: number) => {
    if (!center || !owner || priceIdx === null) return;
    const groups = center.groups.map((g, i) => (i === priceIdx ? { ...g, price } : g));
    setPriceIdx(null);
    try {
      await owner.saveGroups(center.id, groups);
      haptic.success();
      showToast("Narx yangilandi", "ok");
    } catch {
      showToast("Saqlanmadi", "error");
    }
  };

  const setStatus = async (a: Application, status: AppStatus) => {
    if (!owner || !center) return;
    const g = center.groups[a.groupIndex];
    const trial = status === "accepted" && g ? nextLessonMs(g.days, g.time) : null;
    try {
      await owner.setApplicationStatus(a, status, trial);
      haptic.success();
      showToast(status === "accepted" ? "Qabul qilindi — ota-onaga xabar boradi" : status === "rejected" ? "Rad etildi" : "Ko‘rildi deb belgilandi", "ok");
    } catch {
      showToast("Saqlanmadi", "error");
    }
  };

  const sortedApps = [...apps].sort((x, y) => Number(y.status === "new") - Number(x.status === "new") || Number(y.status === "seen") - Number(x.status === "seen") || y.createdMs - x.createdMs);
  const teacherSubjects = center ? [...new Set(center.groups.flatMap(groupSubjects))] : [];
  const activeTab = center?.kind === "tutor" && tab === "teachers" ? "groups" : tab;

  return (
    <div className="scroll-y no-scrollbar bg-bg" style={{ height: "var(--vh)" }}>
      <div className="mx-auto max-w-[680px]">
      <header className="px-4 pb-2" style={{ paddingTop: "calc(14px + var(--safe-top))" }}>
        <div className="flex items-center gap-2 text-subhead text-ink2">
          <LogoMark size={22} /> Ta’lim beruvchi kabineti
        </div>
        <h1 className="mt-2 text-large-title">Salom{tgUser ? `, ${tgUser.first_name}` : ""}</h1>
      </header>

      {!backend ? (
        <SkeletonList count={3} />
      ) : !owner ? (
        <EmptyState kind="applications" title="Kabinet Telegram ichida" text={
            inTelegram
              ? "Kabinetga kirish uchun botdagi «🎓 Ta’lim beruvchi» tugmasini bosing, so‘ng «Kabinetni ochish»ni tanlang."
              : "Kabinet Telegram ichida ishlaydi: botga /start yozing va «🎓 Ta’lim beruvchi» tugmasini bosing."
          } action={{ label: "Ilovaga o‘tish", onClick: goMainApp }} />
      ) : centers === null ? (
        <SkeletonList count={3} />
      ) : !centers.length ? (
        <EmptyState kind="applications" title="Markazingiz hali yo‘q" text="Sizda hali markaz yo‘q. Botda /markaz yozing va «📝 Markazni qo‘shish» orqali 3–5 daqiqada ro‘yxatdan o‘ting — 15 kun bepul." action={{ label: "Botga qaytish", onClick: () => (tg?.close ? tg.close() : goMainApp()) }} />
      ) : (
        <div className="pb-10">
          {centers.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 pt-1">
              {centers.map((c) => (
                <Chip key={c.id} active={c.id === active} onClick={() => setActive(c.id)}>
                  {c.name.replace(/^Namuna:\s*/, "")}
                </Chip>
              ))}
            </div>
          )}

          {center && (
            <>
              <div className="mx-4 mt-3 rounded-card bg-card p-4 shadow-card">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-headline">{center.name}</span>
                  {center.vip && <VipBadge />}
                </div>
                <Button kind="tinted" size="md" className="mt-3 w-full" onClick={() => (haptic.light(), setEditKey((k) => k + 1))}>
                  <Pencil size={16} aria-hidden /> Profilni tahrirlash · rasmlar
                </Button>
                <div className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption ${center.hidden || center.paused ? "bg-red-soft text-red-text" : center.approved ? "bg-green-soft text-green-text" : "bg-gold-soft text-gold-text"}`}>
                  {center.hidden || center.paused ? <EyeOff size={13} aria-hidden /> : center.approved ? <Check size={13} strokeWidth={3} aria-hidden /> : <Hourglass size={13} aria-hidden />}
                  {center.paused ? "Admin vaqtincha to‘xtatgan — xaritada ko‘rinmaydi" : center.hidden ? "Xaritadan yashirilgan" : center.approved ? "Xaritada ko‘rinmoqda" : "Admin tekshiruvida"}
                </div>
                {center.tariff && (
                  <div className="tnum mt-2 text-footnote text-ink2">
                    Tarif: {center.tariff === "vip" ? "VIP" : "Oddiy"} — {fmtSum(billingOf(center).price)}/oy
                  </div>
                )}
              </div>

              <AccountCard c={center} />

              <div className="mx-4 mt-3 grid grid-cols-3 gap-2">
                <Stat icon={<ClipboardList size={17} />} value={stats.fresh} label="Yangi ariza" tone="#1E6FD9" />
                <Stat icon={<Check size={17} />} value={stats.accepted} label="Qabul qilingan" tone="#13804F" />
                <Stat
                  icon={<Users size={17} />}
                  value={center.kind === "school" ? (stats.seats > 0 ? "Bor" : "Yo‘q") : stats.seats}
                  label={center.kind === "school" ? "Bo‘sh o‘rin" : "Bo‘sh joy"}
                  tone="#B45309"
                />
              </div>

              <div className="mx-4 mt-5 flex rounded-[10px] bg-fill p-[2px]" role="tablist">
                {(
                  [
                    ["apps", `Arizalar${stats.fresh ? ` (${stats.fresh})` : ""}`],
                    ["groups", "Guruhlar"],
                    ...(center.kind === "tutor" ? [] : ([["teachers", `O‘qituvchilar${center.teachers.length ? ` (${center.teachers.length})` : ""}`]] as const))
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    role="tab"
                    aria-selected={activeTab === k}
                    onClick={() => (haptic.selection(), setTab(k))}
                    className={`focus-ring h-9 min-w-0 flex-1 truncate rounded-[8px] px-1.5 text-[13px] font-semibold transition-colors ${activeTab === k ? "bg-card text-ink shadow-card" : "text-ink2"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              {activeTab === "apps" ? (
                <div className="mx-4 mt-3 space-y-2.5">
                  {sortedApps.length ? (
                    sortedApps.map((a, i) => <AppCard key={a.id} a={a} i={i} onStatus={(s) => setStatus(a, s)} />)
                  ) : (
                    <EmptyState kind="applications" text="Hozircha ariza yo‘q. Ota-onalar «Bepul sinov darsi» tugmasini bosganda shu yerda va botda chiqadi." />
                  )}
                </div>
              ) : activeTab === "teachers" ? (
                <div className="mx-4 mt-3 space-y-2.5">
                  {center.teachers.length ? (
                    center.teachers.map((t, ti) => (
                      <div key={ti} className="flex items-center gap-3 rounded-card bg-card p-3.5 shadow-card">
                        <Avatar name={t.name} size={46} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-headline">{t.name}</div>
                          <div className="truncate text-footnote text-ink2">
                            {t.subject}
                            {t.experience ? ` · ${t.experience} yil` : ""}
                            {t.about ? ` · ${t.about}` : ""}
                          </div>
                        </div>
                        <button aria-label="Tahrirlash" onClick={() => setTeacherEdit((x) => ({ open: true, idx: ti, key: x.key + 1 }))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-tint active:bg-fill">
                          <Pencil size={17} />
                        </button>
                        <button aria-label="O‘chirish" onClick={() => deleteTeacher(ti)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-red-text active:bg-fill">
                          <Trash2 size={17} />
                        </button>
                      </div>
                    ))
                  ) : (
                    <EmptyState kind="applications" title="O‘qituvchilar hali yo‘q" text="Ustozlar haqidagi ma’lumot ota-onalar ishonchini oshiradi." />
                  )}
                  {center.teachers.length < 12 && (
                    <button
                      onClick={() => setTeacherEdit((x) => ({ open: true, idx: null, key: x.key + 1 }))}
                      className="focus-ring pressable flex w-full items-center justify-center gap-2 rounded-card border-2 border-dashed border-tint/40 py-4 text-headline text-tint"
                    >
                      <Plus size={20} /> O‘qituvchi qo‘shish
                    </button>
                  )}
                </div>
              ) : (
                <div className="mx-4 mt-3 space-y-2.5">
                  {center.groups.map((g, gi) => {
                    const subs = groupSubjects(g);
                    const isSchoolGroup = center.kind === "school" || Boolean(g.name);
                    const hasFree = groupHasSeats(g);
                    return (
                      <div key={gi} className="rounded-card bg-card p-4 shadow-card">
                        <div className="flex items-start gap-3">
                          <SubjectIcon name={subs[0] ?? g.subject} size={42} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-headline">{groupTitle(g)}</div>
                            <div className="tnum mt-0.5 line-clamp-2 text-footnote text-ink2">
                              {isSchoolGroup ? subs.join(", ") : `${g.days.join(", ")} · ${fmtTimeRange(g.time)}`}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <button onClick={() => setPriceIdx(gi)} className="tnum rounded-full bg-tint/10 px-3 py-1.5 text-footnote font-semibold text-tint">
                            {fmtGroupPrice(g.price)}
                          </button>
                          <div className="flex items-center gap-1">
                            <button aria-label="Tahrirlash" onClick={() => setGroupEdit((x) => ({ open: true, idx: gi, key: x.key + 1 }))} className="flex h-9 w-9 items-center justify-center rounded-full text-tint active:bg-fill">
                              <Pencil size={17} />
                            </button>
                            {center.groups.length > 1 && (
                              <button aria-label="O‘chirish" onClick={() => deleteGroup(gi)} className="flex h-9 w-9 items-center justify-center rounded-full text-red-text active:bg-fill">
                                <Trash2 size={17} />
                              </button>
                            )}
                          </div>
                        </div>
                        {isSchoolGroup ? (
                          <div className="mt-3 flex items-center justify-between rounded-[14px] bg-card2 px-3 py-2">
                            <span className="text-subhead font-medium">Bo‘sh o‘rin</span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => setHasFree(gi, true)}
                                className={`focus-ring rounded-full px-3.5 py-1.5 text-footnote font-semibold transition-colors ${hasFree ? "bg-green-soft text-green-text ring-1 ring-[#13804F]" : "bg-card text-ink2"}`}
                              >
                                Bor
                              </button>
                              <button
                                type="button"
                                onClick={() => setHasFree(gi, false)}
                                className={`focus-ring rounded-full px-3.5 py-1.5 text-footnote font-semibold transition-colors ${!hasFree ? "bg-red-soft text-red-text ring-1 ring-[#FF3B30]/60" : "bg-card text-ink2"}`}
                              >
                                Yo‘q
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 flex items-center justify-between rounded-[14px] bg-card2 px-3 py-2">
                            <span className="text-subhead font-medium">Bo‘sh joy</span>
                            <div className="flex items-center gap-3">
                              <button aria-label="Kamaytirish" disabled={g.freeSeats <= 0} onClick={() => setSeats(gi, -1)} className="focus-ring pressable flex h-11 w-11 items-center justify-center rounded-full bg-card text-tint shadow-card disabled:opacity-30">
                                <Minus size={20} />
                              </button>
                              <span className={`tnum w-10 text-center text-title ${g.freeSeats ? "" : "text-red-text"}`}>{g.freeSeats}</span>
                              <button aria-label="Ko‘paytirish" onClick={() => setSeats(gi, 1)} className="focus-ring pressable flex h-11 w-11 items-center justify-center rounded-full bg-tint text-white">
                                <Plus size={20} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {center.groups.length < 10 && (
                    <button
                      onClick={() => setGroupEdit((x) => ({ open: true, idx: null, key: x.key + 1 }))}
                      className="focus-ring pressable flex w-full items-center justify-center gap-2 rounded-card border-2 border-dashed border-tint/40 py-4 text-headline text-tint"
                    >
                      <Plus size={20} /> Guruh qo‘shish
                    </button>
                  )}
                  <p className="px-2 text-footnote text-ink2">O‘zgarishlar xaritada darhol ko‘rinadi. Joy 0 dan ko‘paysa, navbatda turgan ota-onalarga Telegram’da xabar boradi.</p>
                </div>
              )}
            </>
          )}

          {center && <SummaryCard c={center} apps={apps} />}

          <div className="mx-4 mt-6">
            <Button kind="tinted" className="w-full" onClick={goMainApp}>
              <Map size={19} aria-hidden /> Ota-onalar ko‘rinishida ochish
            </Button>
          </div>
        </div>
      )}

      <PriceSheet key={priceIdx ?? -1} group={priceIdx !== null && center ? center.groups[priceIdx] : null} onSave={setPrice} onClose={() => setPriceIdx(null)} />
      {center && (
        <GroupSheet
          key={`og${groupEdit.key}`}
          open={groupEdit.open}
          kind={center.kind}
          initial={groupEdit.idx !== null ? center.groups[groupEdit.idx] : null}
          onSave={saveGroup}
          onClose={() => setGroupEdit((x) => ({ ...x, open: false }))}
        />
      )}
      {center && (
        <TeacherSheet
          key={`ot${teacherEdit.key}`}
          open={teacherEdit.open}
          subjects={teacherSubjects}
          initial={teacherEdit.idx !== null ? center.teachers[teacherEdit.idx] : null}
          onSave={saveTeacher}
          onClose={() => setTeacherEdit((x) => ({ ...x, open: false }))}
        />
      )}
      {center && editKey > 0 && <ProfileEditSheet key={`${center.id}-${editKey}`} center={center} open onClose={() => setEditKey(0)} />}
      </div>
      <OfflineBanner />
    </div>
  );
}
