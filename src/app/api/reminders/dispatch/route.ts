import { reminderSignature, validSignature } from "@/features/reminders/authorize";
import { db } from "@/lib/db";
import { dispatchReminders } from "@/features/reminders/dispatch";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const signature = reminderSignature(request.headers.get("authorization"));
  if (signature) {
    const scheduler = await db.reminderScheduler.findUnique({
      where: { id: 1 },
      select: { secret: true },
    });
    if (scheduler && validSignature(signature, scheduler.secret)) {
      const result = await dispatchReminders();
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }
  }
  return Response.json({ error: "Scheduler authorization required." }, { status: 401 });
}
