import { createHmac, timingSafeEqual } from "node:crypto";

/** A queue or proxy holding one request cannot reuse it after this window. */
export function reminderSignature(header: string | null, now = Date.now()) {
  const match = /^Bearer v1\.(\d{1,12})\.([0-9a-f]{64})$/.exec(header ?? "");
  if (!match) return null;
  const age = Math.floor(now / 60000) - Number(match[1]);
  return age >= -1 && age <= 2 ? { minute: match[1], mac: match[2] } : null;
}

export function validSignature(signature: NonNullable<ReturnType<typeof reminderSignature>>, key: string) {
  const mac = createHmac("sha256", key).update("dayweave:reminders:" + signature.minute).digest();
  return timingSafeEqual(mac, Buffer.from(signature.mac, "hex"));
}
