/* Guruh muharriri:
 * - O‘quv markazi / repetitor: fan, oylik narx (klaviaturada, 0 so‘m ham mumkin) va 1+ ta dars jadvali (kunlar, vaqt, bo‘sh joy).
 * - Xususiy maktab: guruh nomi, fanlar ro‘yxati, oylik narx (0 so‘m ham mumkin), bo‘sh o‘rin bor/yo‘qligi. */
import { Check, Minus, Plus, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SubjectIcon } from "./brand";
import { Button } from "./ios/controls";
import { Sheet } from "./ios/Sheet";
import { groupHasSeats, groupSubjects } from "../lib/format";
import { SUBJECTS } from "../lib/match";
import { haptic } from "../lib/telegram";
import { DAYS, type Day, type Group, type Kind } from "../lib/types";

const DAY_FULL: Record<Day, string> = { Du: "Dushanba", Se: "Seshanba", Ch: "Chorshanba", Pa: "Payshanba", Ju: "Juma", Sh: "Shanba", Ya: "Yakshanba" };

const input = "h-12 w-full rounded-[12px] bg-card px-3.5 text-body text-ink outline-none shadow-card placeholder:text-ink3 focus:ring-2 focus:ring-tint/40";
const fmtPriceText = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits === "0" || /^0+$/.test(digits)) return "0";
  const clean = digits.replace(/^0+/, "");
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

interface ScheduleSlot {
  days: Day[];
  time: string;
  freeSeats: number;
}

function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-1.5 px-1">
      <span className="text-subhead font-semibold">{children}</span>
      {hint && <span className="ml-1.5 text-footnote text-ink3">{hint}</span>}
    </div>
  );
}

function Err({ show, children }: { show: boolean; children: ReactNode }) {
  return show ? <p className="mt-1 px-1 text-footnote text-red-text">{children}</p> : null;
}

function Stepper({ value, onChange, min, max }: { value: number; onChange: (n: number) => void; min: number; max: number }) {
  const b = "focus-ring pressable flex h-11 w-11 items-center justify-center rounded-full bg-fill text-tint disabled:opacity-30";
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label="Kamaytirish" className={b} disabled={value <= min} onClick={() => (haptic.selection(), onChange(value - 1))}>
        <Minus size={20} />
      </button>
      <span className="tnum min-w-[64px] text-center text-title">{value}</span>
      <button type="button" aria-label="Ko‘paytirish" className={b} disabled={value >= max} onClick={() => (haptic.selection(), onChange(value + 1))}>
        <Plus size={20} />
      </button>
    </div>
  );
}

export function GroupSheet({
  open,
  kind = "center",
  initial,
  onSave,
  onClose
}: {
  open: boolean;
  kind?: Kind;
  initial: Group | null;
  onSave: (groups: Group[]) => void;
  onClose: () => void;
}) {
  const isSchool = kind === "school";
  const [pickedSubject, setPickedSubject] = useState(() => (initial && !isSchool ? (SUBJECTS.includes(initial.subject) ? initial.subject : "Boshqa") : ""));
  const [priceText, setPriceText] = useState(() => (initial ? String(initial.price) : ""));
  const [slots, setSlots] = useState<ScheduleSlot[]>(() =>
    initial && !isSchool
      ? [{ days: initial.days, time: initial.time || "08:00–09:30", freeSeats: initial.freeSeats }]
      : [{ days: [], time: "08:00–09:30", freeSeats: 5 }]
  );

  const [groupName, setGroupName] = useState(initial?.name ?? "");
  const [schoolSubjects, setSchoolSubjects] = useState<string[]>(() => (initial ? groupSubjects(initial) : []));
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState(() => (initial && !isSchool && !SUBJECTS.includes(initial.subject) ? initial.subject : ""));
  const [hasFree, setHasFree] = useState<boolean>(() => (initial ? groupHasSeats(initial) : true));
  const [tried, setTried] = useState(false);

  const priceDigits = priceText.replace(/\D/g, "");
  const price = priceDigits ? Math.min(10000000, Number(priceDigits)) : -1;
  const priceOk = price === 0 || (price >= 10000 && price <= 10000000);
  const subject = pickedSubject === "Boshqa" ? custom.trim() : pickedSubject;

  const slotValid = (s: ScheduleSlot) => {
    const [start, end] = s.time.split("–");
    return s.days.length > 0 && !!start && !!end && end > start;
  };
  const slotsOk = slots.length > 0 && slots.every(slotValid);

  const valid = isSchool
    ? groupName.trim().length >= 2 && schoolSubjects.length > 0 && priceOk
    : subject.length >= 2 && slotsOk && priceOk;

  const toggleSchoolSubject = (s: string) => {
    haptic.selection();
    if (s === "Boshqa") {
      setCustomOpen((v) => !v);
      return;
    }
    setSchoolSubjects((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : prev.length < 20 ? [...prev, s] : prev));
  };

  const addCustomSchoolSubject = () => {
    const clean = custom.trim().slice(0, 40);
    if (clean.length < 2) return haptic.error();
    if (!schoolSubjects.includes(clean) && schoolSubjects.length < 20) {
      haptic.selection();
      setSchoolSubjects([...schoolSubjects, clean]);
    }
    setCustom("");
    setCustomOpen(false);
  };

  const patchSlot = (idx: number, p: Partial<ScheduleSlot>) =>
    setSlots((xs) => xs.map((s, j) => (j === idx ? { ...s, ...p } : s)));

  const save = () => {
    setTried(true);
    if (!valid) return haptic.error();
    haptic.success();
    if (isSchool) {
      onSave([
        {
          name: groupName.trim().slice(0, 50),
          subject: schoolSubjects[0],
          subjects: schoolSubjects,
          days: [],
          time: "",
          price,
          freeSeats: hasFree ? 1 : 0,
          hasFreeSeats: hasFree
        }
      ]);
    } else {
      onSave(
        slots.map((s) => ({
          subject,
          days: s.days,
          time: s.time,
          price,
          freeSeats: s.freeSeats
        }))
      );
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={initial ? "Guruhni tahrirlash" : "Yangi guruh"}
      left={
        <button onClick={onClose} className="h-11 px-1 text-body text-tint">
          Bekor
        </button>
      }
      footer={
        <Button className="w-full" onClick={save}>
          Guruhni saqlash
        </Button>
      }
    >
      <div className="space-y-6 px-4 pb-4">
        {isSchool && (
          <div>
            <Label>Guruh nomi</Label>
            <input
              className={`${input} !bg-card2 !shadow-none`}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value.slice(0, 50))}
              placeholder="Masalan: 1-sinf, 5-A sinf, Boshlang‘ich"
              autoFocus={!initial}
            />
            <Err show={tried && groupName.trim().length < 2}>Guruh nomini kiriting</Err>
          </div>
        )}

        <div>
          <Label hint={isSchool ? `${schoolSubjects.length} ta tanlandi` : undefined}>{isSchool ? "Fanlar (bir nechta tanlash mumkin)" : "Fan"}</Label>

          {isSchool && schoolSubjects.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {schoolSubjects.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => (haptic.selection(), setSchoolSubjects((prev) => prev.filter((x) => x !== s)))}
                  className="inline-flex items-center gap-1 rounded-full bg-tint/10 px-3 py-1 text-footnote font-medium text-tint"
                >
                  {s} <X size={13} aria-hidden />
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {SUBJECTS.map((s) => {
              const on = isSchool ? (s === "Boshqa" ? customOpen : schoolSubjects.includes(s)) : pickedSubject === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (isSchool ? toggleSchoolSubject(s) : (haptic.selection(), setPickedSubject(s)))}
                  className={`focus-ring flex items-center gap-2.5 rounded-[14px] p-2 text-left transition-colors ${on ? "bg-tint/10 ring-2 ring-tint" : "bg-card2"}`}
                >
                  <SubjectIcon name={s} size={34} />
                  <span className="truncate text-subhead font-medium">{s === "Boshqa" ? "Boshqa…" : s}</span>
                </button>
              );
            })}
          </div>

          {!isSchool && pickedSubject === "Boshqa" && (
            <input className={`${input} mt-2 !bg-card2 !shadow-none`} value={custom} onChange={(e) => setCustom(e.target.value.slice(0, 40))} placeholder="Fan nomi, masalan: Koreys tili" autoFocus />
          )}

          {isSchool && customOpen && (
            <div className="mt-2 flex gap-2">
              <input
                className={`${input} flex-1 !bg-card2 !shadow-none`}
                value={custom}
                onChange={(e) => setCustom(e.target.value.slice(0, 40))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomSchoolSubject())}
                placeholder="Boshqa fan nomi"
                autoFocus
              />
              <Button kind="tinted" size="md" onClick={addCustomSchoolSubject}>
                Qo‘shish
              </Button>
            </div>
          )}

          <Err show={tried && (isSchool ? schoolSubjects.length === 0 : subject.length < 2)}>
            {isSchool ? "Kamida bitta fan qo‘shing" : "Fanni tanlang"}
          </Err>
        </div>

        <div>
          <Label hint="so‘m (bepul bo‘lsa 0)">Oylik narx</Label>
          <input
            className={`${input} tnum !bg-card2 !shadow-none`}
            inputMode="numeric"
            placeholder={isSchool ? "Masalan: 1 000 000" : "Masalan: 250 000 (yoki 0)"}
            value={fmtPriceText(priceText)}
            onChange={(e) => setPriceText(e.target.value.replace(/\D/g, "").slice(0, 8))}
          />
          <Err show={tried && !priceOk}>Narxni kiriting: 0 so‘m (bepul) yoki 10 000 so‘mdan</Err>
        </div>

        {!isSchool && (
          <div className="space-y-4">
            <Label hint={slots.length > 1 ? `${slots.length} ta vaqt` : undefined}>Guruhlar jadvali</Label>
            {slots.map((s, idx) => {
              const [start, end] = s.time.split("–");
              const timeOk = !!start && !!end && end > start;
              return (
                <div key={idx} className="space-y-4 rounded-card bg-card2 p-3.5">
                  {slots.length > 1 && (
                    <div className="flex items-center justify-between">
                      <span className="text-footnote font-semibold text-ink2">{idx + 1}-vaqt</span>
                      <button
                        type="button"
                        aria-label="Vaqtni o‘chirish"
                        onClick={() => setSlots((xs) => xs.filter((_, j) => j !== idx))}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-red-text active:bg-fill"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}

                  <div>
                    <span className="mb-1.5 block text-footnote font-medium text-ink2">Dars kunlari</span>
                    <div className="flex gap-1.5">
                      {DAYS.map((d) => {
                        const on = s.days.includes(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={on}
                            aria-label={DAY_FULL[d]}
                            onClick={() => (haptic.selection(), patchSlot(idx, { days: on ? s.days.filter((x) => x !== d) : DAYS.filter((x) => x === d || s.days.includes(x)) }))}
                            className={`focus-ring h-11 flex-1 rounded-[10px] text-footnote font-semibold transition-colors ${on ? "bg-tint text-white" : "bg-card text-ink"}`}
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[
                        { l: "Du-Ch-Ju", d: ["Du", "Ch", "Ju"] as Day[] },
                        { l: "Se-Pa-Sh", d: ["Se", "Pa", "Sh"] as Day[] },
                        { l: "Har kuni", d: ["Du", "Se", "Ch", "Pa", "Ju", "Sh"] as Day[] }
                      ].map((x) => (
                        <button key={x.l} type="button" onClick={() => patchSlot(idx, { days: x.d })} className="rounded-full bg-tint/10 px-3 py-1 text-footnote font-medium text-tint">
                          {x.l}
                        </button>
                      ))}
                    </div>
                    <Err show={tried && !s.days.length}>Kamida bitta kunni tanlang</Err>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-footnote font-medium text-ink2">Vaqti (dan — gacha)</span>
                    <div className="flex items-center gap-2">
                      <input type="time" aria-label="Boshlanishi" className={`${input} tnum !shadow-none`} value={start} onChange={(e) => patchSlot(idx, { time: `${e.target.value}–${end}` })} />
                      <span className="text-footnote text-ink2">dan</span>
                      <input type="time" aria-label="Tugashi" className={`${input} tnum !shadow-none`} value={end} onChange={(e) => patchSlot(idx, { time: `${start}–${e.target.value}` })} />
                      <span className="text-footnote text-ink2">gacha</span>
                    </div>
                    <Err show={tried && !timeOk}>Tugash vaqti boshlanishidan keyin bo‘lsin</Err>
                  </div>

                  <div className="flex items-center justify-between rounded-[12px] bg-card px-3 py-2">
                    <div className="text-subhead font-medium">Bo‘sh joylar</div>
                    <Stepper value={s.freeSeats} min={0} max={100} onChange={(n) => patchSlot(idx, { freeSeats: n })} />
                  </div>
                </div>
              );
            })}

            {!initial && slots.length < 6 && (
              <button
                type="button"
                onClick={() => (haptic.selection(), setSlots((xs) => [...xs, { days: xs[0]?.days ?? [], time: "14:00–15:30", freeSeats: 5 }]))}
                className="focus-ring flex w-full items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-tint/40 py-3 text-subhead font-semibold text-tint"
              >
                <Plus size={18} /> Yana vaqt (jadval) qo‘shish
              </button>
            )}
          </div>
        )}

        {isSchool && (
          <div>
            <Label>Guruhda bo‘sh o‘rin bormi?</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={hasFree}
                onClick={() => (haptic.selection(), setHasFree(true))}
                className={`focus-ring flex h-12 items-center justify-center gap-1.5 rounded-[12px] text-subhead font-semibold transition-colors ${hasFree ? "bg-green-soft text-green-text ring-2 ring-[#13804F]" : "bg-card2 text-ink2"}`}
              >
                {hasFree && <Check size={16} strokeWidth={2.5} aria-hidden />} Ha, bo‘sh o‘rin bor
              </button>
              <button
                type="button"
                aria-pressed={!hasFree}
                onClick={() => (haptic.selection(), setHasFree(false))}
                className={`focus-ring flex h-12 items-center justify-center gap-1.5 rounded-[12px] text-subhead font-semibold transition-colors ${!hasFree ? "bg-red-soft text-red-text ring-2 ring-[#FF3B30]/60" : "bg-card2 text-ink2"}`}
              >
                {!hasFree && <X size={16} strokeWidth={2.5} aria-hidden />} Yo‘q, joy to‘lgan
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
