import { currentUser, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/db";
import { publicPushKey, readDeviceSubscription, readDeviceTimezone, validatePushEndpoint } from "@/features/reminders/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function response(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function owner(request: Request) {
  if (!sameOrigin(request)) return response({ error: "This request came from another origin." }, 403);
  const user = await currentUser();
  return user ?? response({ error: "Sign in to manage reminders on this device." }, 401);
}

export async function GET(request: Request) {
  const user = await owner(request);
  if (user instanceof Response) return user;
  try {
    return response({ publicKey: await publicPushKey() });
  } catch {
    return response({ error: "Push service configuration is temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const user = await owner(request);
  if (user instanceof Response) return user;
  const body = await request.json().catch(() => null);
  let device, timezone;
  try {
    device = readDeviceSubscription(body?.subscription);
    timezone = readDeviceTimezone(body?.timezone);
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Invalid subscription." }, 400);
  }
  const { endpoint, p256dh, auth } = device;
  try {
    const updated = await db.$transaction(async tx => {
      await tx.pushSubscription.createMany({ data: [{ userId: user.id, ...device, timezone }], skipDuplicates: true });
      return tx.pushSubscription.updateMany({
        where: { endpoint, userId: user.id },
        data: { p256dh, auth, timezone },
      });
    });
    if (!updated.count) return response({ error: "This device subscription belongs to another account." }, 409);
    return response({ ok: true });
  } catch {
    return response({ error: "The device subscription could not be saved." }, 503);
  }
}

export async function DELETE(request: Request) {
  const user = await owner(request);
  if (user instanceof Response) return user;
  const body = await request.json().catch(() => null);
  let endpoint;
  try {
    endpoint = validatePushEndpoint(body?.endpoint);
  } catch {
    return response({ error: "Invalid browser push endpoint." }, 400);
  }
  try {
    await db.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } });
    return response({ ok: true });
  } catch {
    return response({ error: "The device subscription could not be removed." }, 503);
  }
}
