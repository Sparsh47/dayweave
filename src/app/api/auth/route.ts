import { NextResponse } from "next/server";
import {
  endSession, localMode, registerOwner, sameOrigin, setupAvailable, startSession, verifyLogin,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function GET() {
  return NextResponse.json({ setup: await setupAvailable(), local: localMode() }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return error("This request came from another origin.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return error("Send a JSON request.", 415);
  }
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") return error("Send a valid account request.", 400);
  if (input.action === "logout") {
    await endSession();
    return NextResponse.json({ ok: true });
  }
  if (input.action !== "register" && input.action !== "login") return error("Unknown account action.", 400);
  if (localMode()) return error("Password sign-in is disabled in local mode.", 409);

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = input.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== "string" || !password) {
    return error("Enter an email address and password.", 400);
  }
  if (Buffer.byteLength(password, "utf8") > 72) return error("Passwords can contain up to 72 UTF-8 bytes.", 400);
  if (input.action === "register" && password.length < 10) return error("Use at least 10 characters for your password.", 400);

  const user = input.action === "register" ? await registerOwner(email, password) : await verifyLogin(email, password);
  if (!user) return input.action === "register"
    ? error("An owner already exists. Sign in to continue.", 409)
    : error("The email or password is incorrect.", 401);
  await startSession(user.id, request);
  return NextResponse.json({ ok: true });
}
