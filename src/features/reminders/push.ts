import { ECDH } from "node:crypto";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { db } from "@/lib/db";

export type DeviceKeys = { endpoint: string; p256dh: string; auth: string };
export type ReminderPayload = { title: string; body: string; url: string; tag: string };

export function validatePushEndpoint(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || value !== value.trim()) {
    throw new Error("Invalid browser push endpoint.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid browser push endpoint.");
  }
  const host = url.hostname;
  const supported =
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com");
  if (!supported || url.protocol !== "https:" || url.port || url.username || url.password || url.hash || url.pathname === "/" || url.href.length > 2048) {
    throw new Error("This endpoint is not a supported browser push service.");
  }
  return url.href;
}

function decodeKey(value: unknown, length: number) {
  if (typeof value !== "string" || value.length > 90 || !/^[a-zA-Z0-9_-]+={0,2}$/.test(value)) {
    throw new Error("Invalid browser encryption keys.");
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.length !== length || value.replace(/=+$/, "") !== decoded.toString("base64url")) {
    throw new Error("Invalid browser encryption keys.");
  }
  return decoded;
}

export function readDeviceSubscription(value: unknown): DeviceKeys {
  const subscription = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = validatePushEndpoint(subscription?.endpoint);
  const publicKey = decodeKey(subscription?.keys?.p256dh, 65);
  if (publicKey[0] !== 4) throw new Error("Invalid browser encryption keys.");
  try {
    ECDH.convertKey(publicKey, "prime256v1");
  } catch {
    throw new Error("Invalid browser encryption keys.");
  }
  return { endpoint, p256dh: publicKey.toString("base64url"), auth: decodeKey(subscription?.keys?.auth, 16).toString("base64url") };
}

export function readDeviceTimezone(value: unknown): string {
  if (typeof value === "string" && value.length <= 100 && /^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) {
    try {
      return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
    } catch { /* Unknown IANA timezone. */ }
  }
  throw new Error("Choose a valid device timezone.");
}

async function pushIdentity() {
  const where = { id: 1 };
  const select = { publicKey: true, privateKey: true };
  const existing = await db.pushIdentity.findUnique({ where, select });
  if (existing) return existing;

  // A concurrent cold start can generate its own candidate. Every process reads
  // the winning pair before handing a public key to a browser or signing a push.
  await db.pushIdentity.createMany({ data: [{ id: 1, ...generateVAPIDKeys() }], skipDuplicates: true });
  return db.pushIdentity.findUniqueOrThrow({ where, select });
}

export async function publicPushKey() {
  return (await pushIdentity()).publicKey;
}

function contactSubject(): string {
  if (process.env.VAPID_SUBJECT) {
    try {
      const url = new URL(process.env.VAPID_SUBJECT);
      if ((url.protocol === "mailto:" && url.pathname.includes("@")) || url.protocol === "https:") return url.href;
    } catch { /* Report a configuration error without including the value. */ }
    throw new Error("Set VAPID_SUBJECT to an HTTPS contact URL or a mailto address.");
  }
  const hosts = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL];
  const origins = [process.env.APP_URL, ...hosts.filter(Boolean).map(host => "https://" + host)];
  for (const candidate of origins) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && url.hostname !== "localhost" && !url.username && !url.password) return url.origin;
    } catch { /* Try the next installed deployment address. */ }
  }
  return "https://github.com/sparsh47/dayweave";
}

export async function sendReminder(subscription: DeviceKeys, payload: ReminderPayload, ttlSeconds: number) {
  const endpoint = validatePushEndpoint(subscription.endpoint);
  const keys = await pushIdentity();
  return sendNotification(
    { endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
    JSON.stringify(payload),
    {
      TTL: Math.max(0, Math.floor(ttlSeconds)),
      urgency: "high",
      timeout: 10_000,
      vapidDetails: { subject: contactSubject(), ...keys },
    },
  );
}
