/* O‘qituvchi muharriri: ism, fan, tajriba va qisqacha izoh (RegisterApp va OwnerApp uchun umumiy). */
import { Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar, Button, Chip } from "./ios/controls";
import { Sheet } from "./ios/Sheet";
import { SUBJECTS } from "../lib/match";
import { haptic } from "../lib/telegram";
import type { Teacher } from "../lib/types";

const input = "h-12 w-full rounded-[12px] bg-card px-3.5 text-body text-ink outline-none shadow-card placeholder:text-ink3 focus:ring-2 focus:ring-tint/40";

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

function Stepper({ value, onChange, min, max, suffix }: { value: number; onChange: (n: number) => void; min: number; max: number; suffix?: string }) {
  const b = "focus-ring pressable flex h-11 w-11 items-center justify-center rounded-full bg-fill text-tint disabled:opacity-30";
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label="Kamaytirish" className={b} disabled={value <= min} onClick={() => (haptic.selection(), onChange(value - 1))}>
        <Minus size={20} />
      </button>
      <span className="tnum min-w-[64px] text-center text-title">
        {value}
        {suffix && <span className="ml-1 text-subhead font-normal text-ink2">{suffix}</span>}
      </span>
      <button type="button" aria-label="Ko‘paytirish" className={b} disabled={value >= max} onClick={() => (haptic.selection(), onChange(value + 1))}>
        <Plus size={20} />
      </button>
    </div>
  );
}

export function TeacherSheet({
  open,
  initial,
  subjects,
  onSave,
  onClose
}: {
  open: boolean;
  initial: Teacher | null;
  subjects: string[];
  onSave: (t: Teacher) => void;
  onClose: () => void;
}) {
  const [t, setT] = useState<Teacher>(initial ?? { name: "", subject: subjects[0] ?? "", experience: 3, about: "" });
  const [tried, setTried] = useState(false);
  const valid = t.name.trim().length >= 3 && t.subject.trim().length >= 2;
  const save = () => {
    setTried(true);
    if (!valid) return haptic.error();
    haptic.success();
    onSave({ ...t, name: t.name.trim(), subject: t.subject.trim(), about: t.about.trim() });
  };
  const options = [...new Set([...subjects, ...SUBJECTS.filter((s) => s !== "Boshqa")])];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={initial ? "O‘qituvchini tahrirlash" : "Yangi o‘qituvchi"}
      left={
        <button onClick={onClose} className="h-11 px-1 text-body text-tint">
          Bekor
        </button>
      }
      footer={
        <Button className="w-full" onClick={save}>
          Saqlash
        </Button>
      }
    >
      <div className="space-y-6 px-4 pb-4">
        <div className="flex justify-center">
          <Avatar name={t.name || "?"} size={72} />
        </div>
        <div>
          <Label>Ism va familiya</Label>
          <input
            className={`${input} !bg-card2 !shadow-none`}
            value={t.name}
            onChange={(e) => setT({ ...t, name: e.target.value.slice(0, 60) })}
            placeholder="Masalan, Nilufar Rahimova"
            autoFocus={!initial}
          />
          <Err show={tried && t.name.trim().length < 3}>Ismni kiriting</Err>
        </div>
        <div>
          <Label>Fani</Label>
          <div className="flex flex-wrap gap-2">
            {options.map((s) => (
              <Chip key={s} active={t.subject === s} onClick={() => setT({ ...t, subject: s })}>
                {s}
              </Chip>
            ))}
          </div>
          <Err show={tried && t.subject.trim().length < 2}>Fanni tanlang</Err>
        </div>
        <div className="flex items-center justify-between rounded-card bg-card2 p-4">
          <div className="text-body font-medium">Tajribasi</div>
          <Stepper value={t.experience ?? 0} min={0} max={50} suffix="yil" onChange={(n) => setT({ ...t, experience: n })} />
        </div>
        <div>
          <Label hint="ixtiyoriy">Qisqacha</Label>
          <input
            className={`${input} !bg-card2 !shadow-none`}
            value={t.about}
            onChange={(e) => setT({ ...t, about: e.target.value.slice(0, 80) })}
            placeholder="Masalan: IELTS 8.0, CELTA sertifikati"
          />
        </div>
      </div>
    </Sheet>
  );
}
