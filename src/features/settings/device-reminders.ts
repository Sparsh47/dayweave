import { registerDayweaveWorker } from "@/lib/pwa";

const api = "/api/reminders/subscription";
export const preferenceKey = "dayweave:device-reminders:v1";
type Preference = {
  owner: string;
  enabled: boolean;
  endpoint: string;
  key?: string;
};
export type DeviceStatus = "off" | "on" | "reconnect" | "disconnect";
export type DeviceSupport =
  "ready" | "https" | "homescreen" | "unsupported" | "denied";

export function inApp() {
  return (
    !!(navigator as Navigator & { standalone?: boolean }).standalone ||
    window.matchMedia("(display-mode: standalone), (display-mode: minimal-ui)")
      .matches
  );
}

export function applePlatform() {
  const ua = navigator.userAgent;
  if (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  )
    return "ios";
  return /Macintosh/.test(ua) &&
    /Safari\//.test(ua) &&
    !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(ua)
    ? "safari"
    : "other";
}

export function deviceSupport(): DeviceSupport {
  if (!window.isSecureContext) return "https";
  if (applePlatform() === "ios" && !inApp()) return "homescreen";
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

function preference(): Preference | null {
  try {
    const value = JSON.parse(localStorage.getItem(preferenceKey) || "null");
    return value &&
      typeof value.owner === "string" &&
      typeof value.enabled === "boolean" &&
      typeof value.endpoint === "string"
      ? value
      : null;
  } catch {
    return null;
  }
}
export function devicePreference(owner: string) {
  const p = preference();
  return p?.owner === owner ? p : null;
}

function persist(value: Preference | null) {
  if (value) localStorage.setItem(preferenceKey, JSON.stringify(value));
  else localStorage.removeItem(preferenceKey);
}

async function request(method: string, data?: object) {
  const res = await fetch(api, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    ...(data && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(result.error || "Could not reach the reminder service.");
  return result;
}

function decodeKey(value: string) {
  if (!value) throw new Error("The server has no reminder key configured.");
  const str = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(str, (c) => c.charCodeAt(0));
}

function usesKey(sub: PushSubscription, key: Uint8Array, savedMatch: boolean) {
  const old = sub.options?.applicationServerKey;
  if (!old) return savedMatch;
  const bytes = new Uint8Array(old);
  return bytes.length === key.length && bytes.every((v, i) => v === key[i]);
}

let pending: Promise<unknown> = Promise.resolve();
async function exclusive<T>(job: () => Promise<T>): Promise<T> {
  if (navigator.locks)
    return await navigator.locks.request("dayweave:reminder-device", job);
  const result = pending.then(job, job);
  pending = result.catch(() => {});
  return result;
}

async function activeRegistration() {
  await registerDayweaveWorker();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                "The notification worker is unavailable. Reload and try again.",
              ),
            ),
          12000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function disconnect(owner: string, saved: Preference) {
  // Keep the opt-out durable while a failed server cleanup awaits the next visit.
  persist({ ...saved, enabled: false });
  const sub = await currentSubscription().catch(() => null);
  const endpoints = new Set(
    [saved.endpoint, sub?.endpoint].filter((value): value is string => !!value),
  );
  await Promise.all([
    sub?.unsubscribe(),
    ...[...endpoints].map((endpoint) => request("DELETE", { endpoint })),
  ]);
  if (preference()?.owner === owner) persist(null);
}

async function connect(owner: string, previous: Preference | null) {
  const key = (await request("GET")).publicKey as string;
  const publicKey = decodeKey(key);
  const registration = await activeRegistration();
  let sub = await registration.pushManager.getSubscription();
  const retired = new Set<string>();
  if (
    sub &&
    !usesKey(
      sub,
      publicKey,
      previous?.key === key && previous.endpoint === sub.endpoint,
    )
  ) {
    retired.add(sub.endpoint);
    await sub.unsubscribe();
    sub = null;
  }
  if (previous?.endpoint) retired.add(previous.endpoint);
  sub ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  retired.delete(sub.endpoint);
  try {
    for (const endpoint of retired) await request("DELETE", { endpoint });
    await request("POST", {
      subscription: sub.toJSON(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    });
    persist({ owner, enabled: true, endpoint: sub.endpoint, key });
  } catch (error) {
    // A new opt-in is confirmed only after both the server and this device saved it.
    if (!previous?.enabled) await sub.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function enableDevice(owner: string) {
  if (deviceSupport() !== "ready")
    throw new Error("Notifications are unavailable on this device.");
  // Some browsers require the permission request in the original button click.
  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (permission !== "granted")
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked in this browser’s site settings."
        : "Permission was dismissed. Reminders are off.",
    );
  await exclusive(async () => {
    const old = preference();
    if (old && old.owner !== owner) {
      const sub = await currentSubscription();
      await sub?.unsubscribe();
      persist(null);
    }
    await connect(owner, devicePreference(owner));
  });
}

export function disableDevice(owner: string) {
  return exclusive(async () => {
    const saved = devicePreference(owner);
    if (saved) await disconnect(owner, saved);
  });
}

export function reconcileDevice(owner: string): Promise<DeviceStatus> {
  return exclusive(async () => {
    const old = preference();
    if (!old) {
      if (!window.isSecureContext || !("PushManager" in window)) return "off";
      // Clearing site preferences can leave a live PushManager subscription behind.
      const orphan = await currentSubscription();
      if (orphan)
        await disconnect(owner, {
          owner,
          enabled: false,
          endpoint: orphan.endpoint,
        });
      return "off";
    }
    if (old.owner !== owner) {
      // A different account must explicitly enable its own reminders.
      const sub = await currentSubscription();
      await sub?.unsubscribe();
      persist(null);
      return "off";
    }
    if (
      !old.enabled ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      await disconnect(owner, old);
      return "off";
    }
    await connect(owner, old);
    return "on";
  });
}

export function logoutEndpoint(owner: string) {
  return exclusive(async () => {
    const saved = devicePreference(owner);
    const sub = await currentSubscription().catch(() => null);
    const endpoint = sub?.endpoint || saved?.endpoint;
    if (endpoint) persist({ owner, enabled: false, endpoint });
    return endpoint;
  });
}

export function forgetSignedOutDevice(owner: string) {
  return exclusive(async () => {
    const saved = devicePreference(owner);
    if (!saved) return;
    const sub = await currentSubscription();
    await sub?.unsubscribe();
    persist(null);
  });
}
