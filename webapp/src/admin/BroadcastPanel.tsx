/* Admin → «Xabarnoma»: bot foydalanuvchilariga xabar (matn, ixtiyoriy rasm va tugma).
 * Yuborishni bot bajaradi (Telegram cheklovi ichida, bloklaganlarni sanaydi); bu yerda — tuzish, oldindan ko‘rish, tarix. */
import { ImagePlus, Megaphone, Send, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Segmented } from "../components/ios/controls";
import type { AdminApi, Broadcast, BroadcastAudience } from "../lib/backend";
import { fmtListTime } from "../lib/format";
import { compressImage } from "../lib/image";
import { haptic } from "../lib/telegram";
import { useApp } from "../store/app";

const AUDIENCE: Record<BroadcastAudience, string> = { all: "Hamma", owners: "Markaz egalari", me: "Faqat o‘zimga (sinov)" };
const STATUS: Record<Broadcast["status"], { t: string; cls: string }> = {
  pending: { t: "Navbatda", cls: "bg-fill text-ink2" },
  sending: { t: "Yuborilmoqda", cls: "bg-tint/10 text-tint" },
  done: { t: "Yuborildi", cls: "bg-green-soft text-green-text" },
  cancelled: { t: "To‘xtatildi", cls: "bg-gold-soft text-gold-text" },
  error: { t: "Xato", cls: "bg-red-soft text-red-text" }
};
const field = "w-full rounded-[12px] bg-card2 px-3 text-body outline-none focus:ring-2 focus:ring-tint/40";

export function BroadcastPanel({ api, botUsers }: { api: AdminApi; botUsers: number }) {
  const showToast = useApp((s) => s.showToast);
  const [audience, setAudience] = useState<BroadcastAudience>("me");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [btnText, setBtnText] = useState("");
  const [btnUrl, setBtnUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Broadcast[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => api.watchBroadcasts(setHistory), [api]);

  const limit = photo ? 1024 : 4096;
  const urlOk = !btnText.trim() || /^https:\/\/\S{3,300}$/.test(btnUrl.trim());
  const valid = text.trim().length > 0 && text.length <= limit && urlOk;
  const sending = history.some((b) => b.status === "sending" || b.status === "pending");

  const pickPhoto = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    try {
      setPhoto(await compressImage(f));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Rasmni qo‘shib bo‘lmadi", "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const send = async () => {
    if (!valid) return;
    const who = audience === "me" ? "faqat sizga (sinov)" : audience === "owners" ? "barcha markaz egalariga" : `barcha bot foydalanuvchilariga (taxminan ${botUsers}+)`;
    if (!confirm(`Xabar ${who} yuborilsinmi?`)) return;
    setBusy(true);
    try {
      await api.sendBroadcast({ text: text.trim(), audience, buttonText: btnText.trim() || null, buttonUrl: btnText.trim() ? btnUrl.trim() : null, photo });
      haptic.success();
      showToast(audience === "me" ? "Sinov xabari yuborilmoqda — Telegram’ni tekshiring" : "Yuborish boshlandi — jarayon pastda", "ok");
      if (audience !== "me") {
        setText("");
        setPhoto(null);
        setBtnText("");
        setBtnUrl("");
        setAudience("me");
      }
    } catch (e) {
      console.error(e);
      showToast("Yuborib bo‘lmadi (ruxsat yoki internet)", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
      <section className="rounded-card bg-card p-4 shadow-card">
        <h2 className="flex items-center gap-2 text-headline">
          <Megaphone size={18} className="text-tint" aria-hidden /> Yangi xabar
        </h2>
        <div className="mt-3">
          <Segmented
            label="Kimga"
            value={audience}
            onChange={setAudience}
            options={(Object.keys(AUDIENCE) as BroadcastAudience[]).map((k) => ({ value: k, label: AUDIENCE[k] }))}
          />
          <p className="mt-1.5 text-footnote text-ink2">
            {audience === "me"
              ? "Avval o‘zingizga yuborib, ko‘rinishini tekshiring."
              : audience === "owners"
                ? "Markaz va repetitor egalariga."
                : `Botga kirgan, ilovani ochgan va ariza qoldirganlarga (taxminan ${botUsers}+). Botni bloklaganlarga yetmaydi.`}
          </p>
        </div>

        <label className="mt-4 block">
          <span className="mb-1.5 flex justify-between text-footnote font-semibold text-ink2">
            <span>Matn</span>
            <span className={`tnum ${text.length > limit ? "text-red-text" : ""}`}>
              {text.length}/{limit}
            </span>
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder="Masalan: 🎉 Rishtonda 10 ta yangi markaz qo‘shildi! Ingliz tili va IT guruhlarida bo‘sh joylar bor."
            className={`${field} resize-y py-2.5`}
          />
        </label>

        <div className="mt-3">
          <span className="mb-1.5 block text-footnote font-semibold text-ink2">Rasm (ixtiyoriy)</span>
          {photo ? (
            <div className="relative inline-block">
              <img src={photo} alt="Xabar rasmi" className="h-28 rounded-[12px] object-cover" />
              <button aria-label="Rasmni olib tashlash" onClick={() => setPhoto(null)} className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white">
                <Trash2 size={15} />
              </button>
            </div>
          ) : (
            <Button kind="tinted" size="md" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={17} aria-hidden /> Rasm qo‘shish
            </Button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(e.target.files)} aria-label="Rasm tanlash" />
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-footnote font-semibold text-ink2">Tugma matni (ixtiyoriy)</span>
            <input value={btnText} onChange={(e) => setBtnText(e.target.value)} maxLength={40} placeholder="📱 Ilovani ochish" className={`${field} h-11`} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-footnote font-semibold text-ink2">Tugma havolasi</span>
            <input value={btnUrl} onChange={(e) => setBtnUrl(e.target.value)} disabled={!btnText.trim()} placeholder="https://…" className={`${field} h-11 disabled:opacity-50`} />
            {!urlOk && <span className="mt-1 block text-caption text-red-text">Havola https:// bilan boshlansin</span>}
          </label>
        </div>

        <Button className="mt-4 w-full" disabled={!valid || busy} loading={busy} onClick={send}>
          <Send size={17} aria-hidden /> {audience === "me" ? "O‘zimga yuborish (sinov)" : "Yuborish"}
        </Button>
        {sending && audience !== "me" && <p className="mt-2 text-center text-footnote text-ink2">Oldingi xabar hali yuborilmoqda — tugashini kuting.</p>}
      </section>

      <div className="space-y-4">
        <section className="rounded-card bg-card p-4 shadow-card">
          <h2 className="text-headline">Ko‘rinishi</h2>
          <div className="mt-3 rounded-[16px] bg-[#E7EEF6] p-3 dark:bg-[#0E1621]">
            <div className="max-w-[320px] overflow-hidden rounded-[14px] bg-white shadow-sm dark:bg-[#182533]">
              {photo && <img src={photo} alt="" className="max-h-52 w-full object-cover" />}
              <p className="whitespace-pre-wrap break-words px-3 py-2 text-[15px] leading-snug text-[#0F1419] dark:text-white">{text || "Xabar matni shu yerda ko‘rinadi"}</p>
            </div>
            {btnText.trim() && <div className="mt-1 max-w-[320px] rounded-[10px] bg-white/70 py-2 text-center text-[14px] font-medium text-[#2481CC] dark:bg-[#182533]/80">{btnText}</div>}
          </div>
        </section>

        <section className="rounded-card bg-card p-4 shadow-card">
          <h2 className="text-headline">Oxirgi xabarlar</h2>
          {history.length ? (
            <ul className="mt-3 space-y-2.5">
              {history.map((b) => {
                const st = STATUS[b.status];
                const pct = b.total ? Math.round((b.progress / b.total) * 100) : b.status === "done" ? 100 : 0;
                return (
                  <li key={b.id} className="rounded-[12px] bg-card2 p-3">
                    <div className="flex items-center gap-2 text-footnote">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${st.cls}`}>{st.t}</span>
                      <span className="text-ink2">{AUDIENCE[b.audience]}</span>
                      <span className="ml-auto text-ink3">{fmtListTime(b.createdMs)}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-subhead">
                      {b.hasPhoto ? "🖼 " : ""}
                      {b.text}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-tint transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="tnum mt-1.5 flex flex-wrap items-center gap-x-3 text-caption text-ink2">
                      <span>✅ {b.sent} yetdi</span>
                      <span>🚫 {b.blocked} bloklagan</span>
                      {b.failed > 0 && <span>⚠️ {b.failed} yetmadi</span>}
                      <span>jami {b.total || "…"}</span>
                      {(b.status === "sending" || b.status === "pending") && (
                        <button onClick={() => api.cancelBroadcast(b.id).catch(() => showToast("To‘xtatib bo‘lmadi", "error"))} className="ml-auto inline-flex items-center gap-1 font-semibold text-red-text">
                          <Square size={12} aria-hidden /> To‘xtatish
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-footnote text-ink2">Hali xabar yuborilmagan.</p>
          )}
        </section>
      </div>
    </div>
  );
}
