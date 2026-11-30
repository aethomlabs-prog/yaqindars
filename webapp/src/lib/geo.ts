import { hasTgLocation, inTelegram, tgLocation, type Fix } from "./telegram";

export type { Fix };

export { RISHTON, distanceKm, formatDistance, routeUrl, googleRouteUrl } from "@shared/geo";

const fromBrowser = (p: GeolocationPosition): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy ?? null });

/* Ruxsat faqat BIR MARTA so‘ralsin:
 *  - Telegram ichida — faqat Telegram LocationManager (ruxsatni Telegram o‘zi eslab qoladi).
 *    Webview’ning navigator.geolocation’i har ochilganda qayta so‘raydi — uni ishlatmaymiz.
 *  - Brauzerda — ruxsat allaqachon berilgan bo‘lsa yoki hali hech so‘ralmagan bo‘lsa; rad etilgan bo‘lsa — faqat tugma bosilganda. */
const ASKED_KEY = "yd_geo_asked";
const LAST_KEY = "yd_geo_last";
function store(k: string, v?: string): string | null {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

/** Oxirgi ma’lum joylashuv (xarita darhol shu yerda ochiladi, ruxsat so‘ramasdan) */
export function lastKnownFix(): Fix | null {
  try {
    const f = JSON.parse(store(LAST_KEY) || "null");
    return f && typeof f.lat === "number" && typeof f.lng === "number" ? f : null;
  } catch {
    return null;
  }
}
const remember = (f: Fix) => {
  store(LAST_KEY, JSON.stringify({ lat: +f.lat.toFixed(5), lng: +f.lng.toFixed(5), acc: f.acc }));
  return f;
};

async function browserPermission(): Promise<PermissionState | "unknown"> {
  try {
    return (await navigator.permissions?.query({ name: "geolocation" as PermissionName }))?.state ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Avtomatik (tugma bosilmasdan) joylashuvni so‘rash mumkinmi — ruxsat oynasi qayta-qayta chiqmasin */
export async function canAutoLocate(): Promise<boolean> {
  if (inTelegram && hasTgLocation()) return true; // Telegram bir marta so‘raydi va eslab qoladi
  const st = await browserPermission();
  if (st === "granted") return true;
  if (st === "denied") return false;
  return !store(ASKED_KEY); // hali hech so‘ramagan bo‘lsak — bir marta so‘raymiz
}

function browserFix(timeout: number): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("unsupported"));
    store(ASKED_KEY, "1");
    navigator.geolocation.getCurrentPosition((p) => resolve(fromBrowser(p)), reject, { enableHighAccuracy: true, timeout, maximumAge: 15000 });
  });
}

/** Aniq joylashuv: Telegram ichida — Telegram LocationManager, brauzerda — GPS. */
export async function getCurrentPosition(timeout = 12000): Promise<Fix> {
  if (inTelegram && hasTgLocation()) {
    const t = await tgLocation();
    if (t) return remember(t);
    throw new Error("denied");
  }
  return remember(await browserFix(timeout));
}

/** Joylashuvni doimiy kuzatish (xarita ochiq paytida). Qaytaradi: to‘xtatish funksiyasi. */
export function watchPosition(onFix: (f: Fix) => void, onDenied?: () => void): () => void {
  let stopped = false;
  let id: number | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;
  if (inTelegram && hasTgLocation()) {
    // Telegram: har 10 soniyada (ruxsat berilgan bo‘lsa — qayta so‘ramaydi)
    poll = setInterval(async () => {
      const t = await tgLocation(true);
      if (t && !stopped) onFix(remember(t));
    }, 10000);
  } else {
    canAutoLocate().then((ok) => {
      if (!ok || stopped || !navigator.geolocation) return;
      store(ASKED_KEY, "1");
      id = navigator.geolocation.watchPosition(
        (p) => onFix(remember(fromBrowser(p))),
        (e) => {
          if (e.code === e.PERMISSION_DENIED) onDenied?.();
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
      );
    });
  }
  return () => {
    stopped = true;
    if (id !== null) navigator.geolocation.clearWatch(id);
    if (poll) clearInterval(poll);
  };
}
