import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { Prisma, User } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { db } from "@/lib/db";

const cookieName = "dayweave_session";
const sessionSeconds = 60 * 60 * 24 * 30;
const localEmail = "local@dayweave.invalid";
const localPlaceholder = "local-mode";
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");

export const localMode = () => process.env.SINGLE_USER_MODE === "true";

async function lockBootstrap(tx: Prisma.TransactionClient) {
  // Serialize first-use registration and automatic local-owner creation.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(945693, 1)`;
}

export async function setupAvailable() {
  if (localMode()) return false;
  return !(await db.user.findFirst({
    where: { passwordHash: { not: localPlaceholder } },
    select: { id: true },
  }));
}

export async function currentUser(): Promise<User | null> {
  if (localMode()) {
    const owner = await db.user.findFirst({ orderBy: { createdAt: "asc" } });
    if (owner) return owner;
    return db.$transaction(async (tx) => {
      await lockBootstrap(tx);
      const existing = await tx.user.findFirst({ orderBy: { createdAt: "asc" } });
      return existing ?? tx.user.create({ data: { email: localEmail, passwordHash: localPlaceholder } });
    });
  }

  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await db.session.findUnique({ where: { tokenHash: tokenHash(token) }, include: { user: true } });
  return session && session.expiresAt > new Date() ? session.user : null;
}

export async function registerAccount(email: string, password: string, firstSetup: boolean) {
  if (localMode()) return null;
  const passwordHash = await hash(password, 12);
  return db.$transaction(async (tx) => {
    await lockBootstrap(tx);
    if (firstSetup) {
      const owner = await tx.user.findFirst({ orderBy: { createdAt: "asc" } });
      if (owner) {
        if (owner.passwordHash !== localPlaceholder) return null;
        // Only the original first-run flow can claim an existing local planner.
        return tx.user.update({ where: { id: owner.id }, data: { email, passwordHash } });
      }
    } else {
      const pendingSetup = await tx.user.findFirst({ where: { passwordHash: localPlaceholder }, select: { id: true } });
      if (pendingSetup) return null;
    }
    if (await tx.user.findUnique({ where: { email }, select: { id: true } })) return null;
    return tx.user.create({ data: { email, passwordHash } });
  });
}

export async function verifyLogin(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.passwordHash === localPlaceholder) return null;
  return (await compare(password, user.passwordHash)) ? user : null;
}

function requestProtocol(request: Request) {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return forwarded === "https" || forwarded === "http" ? forwarded + ":" : new URL(request.url).protocol;
}

export function sameOrigin(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true; // Also support API clients that omit Origin.
  try {
    const canonical = process.env.APP_URL;
    if (canonical) return origin === new URL(canonical).origin;
    const source = new URL(origin);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    return source.protocol === requestProtocol(request) && source.host === host;
  } catch {
    return false;
  }
}

export async function startSession(userId: string, request: Request) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + sessionSeconds * 1000);
  const jar = await cookies();
  const previous = jar.get(cookieName)?.value;
  await db.$transaction([
    db.session.deleteMany({
      where: { OR: [{ expiresAt: { lte: new Date() } }, ...(previous ? [{ tokenHash: tokenHash(previous) }] : [])] },
    }),
    db.session.create({ data: { userId, tokenHash: tokenHash(token), expiresAt } }),
  ]);
  const secure = process.env.APP_URL
    ? new URL(process.env.APP_URL).protocol === "https:"
    : requestProtocol(request) === "https:";
  jar.set(cookieName, token, { httpOnly: true, sameSite: "lax", secure, path: "/", expires: expiresAt });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  jar.delete(cookieName);
}
