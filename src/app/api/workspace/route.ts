import { currentUser, sameOrigin } from "@/lib/auth";
import { readBookChange, readLogChange, readWorkspace, snapshot } from "@/lib/snapshot";
import { db } from "@/lib/db";
import { readPreferences } from "@/lib/preferences";
import { validDateKey } from "@/features/timetable/engine";
import { timetableAction } from "@/features/timetable/server";
import { habitAction } from "@/features/habits/server";
import { bookAction } from "@/features/books/server";
import { linkAction } from "@/features/links/server";
import { saveJournal } from "@/features/journal/server";
import { addSampleDay } from "@/lib/sample";
export const dynamic = "force-dynamic";
const failure = (error: string, status: number) =>
  Response.json({ error }, { status });
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return failure("Sign in to open your workspace.", 401);
  const params = new URL(req.url).searchParams;
  const date = params.get("date");
  if (!validDateKey(date)) return failure("Choose a valid date.", 400);
  return Response.json(await snapshot(user.id, date, params.get("compact") === "1"), {
    headers: { "Cache-Control": "no-store" },
  });
}
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return failure("This request came from another origin.", 403);
  const user = await currentUser();
  if (!user) return failure("Sign in to continue.", 401);
  const body = await req.json().catch(() => null);
  if (
    typeof body?.action !== "string" ||
    !body.payload ||
    typeof body.payload !== "object" ||
    Array.isArray(body.payload)
  )
    return failure("Invalid workspace request.", 400);
  const { action, payload } = body;
  const compact = body.compact === true;
  try {
    if (action === "journal.save") {
      const { day, conflict } = await saveJournal(user.id, payload);
      const result = { id: day.id, conflict, ...(conflict && { saved: day.summary }) };
      return Response.json(compact ? { result, changes: { entities: [day] } } : result);
    }
    if (action === "settings.save") {
      const result = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 2))::text`;
        const before = await tx.settings.findUnique({
          where: { userId: user.id },
        });
        const preferences = readPreferences({
          ...readPreferences(before?.preferences),
          ...payload,
        });
        return tx.settings.upsert({
          where: { userId: user.id },
          create: { userId: user.id, preferences },
          update: { preferences },
        });
      });
      return Response.json(compact ? { changes: { settings: result.preferences }, result: result.preferences } : result.preferences);
    }
    if (action === "sample.add") {
      const result = await addSampleDay(user.id, payload.date);
      return compact ? changed(user.id, action, result) : Response.json(result);
    }
    const run = (
      {
        habit: habitAction,
        time: timetableAction,
        book: (id: string, name: string, values: Record<string, unknown>) => bookAction(id, name, values, compact),
        link: linkAction,
      } as Record<
        string,
        (
          id: string,
          name: string,
          body: Record<string, any>,
        ) => Promise<unknown>
      >
    )[action.split(".")[0]];
    if (
      typeof run !== "function" ||
      !["habit", "time", "book", "link"].includes(action.split(".")[0])
    )
      return failure("Unknown workspace action.", 400);
    const result = await run(user.id, action, payload);
    if (compact) return changed(user.id, action, result);
    if (action === "time.done" || action === "time.move") return Response.json({ ok: true });
    return Response.json(result ?? { ok: true });
  } catch (error) {
    if (error instanceof Error && !error.name.startsWith("Prisma"))
      return failure(error.message, 400);
    console.error(
      "Workspace mutation failed",
      action,
      error instanceof Error ? error.name : "error",
    );
    return failure(
      "The change could not be saved. Refresh your workspace and try again.",
      409,
    );
  }
}

// The write has committed by this point. A failed follow-up read must never
// tell the browser to repeat a successful create.
async function changed(userId: string, action: string, result: any) {
  const receipt = result?.id ? { id: result.id } : result ?? { ok: true };
  try {
    if (action === "habit.ensureDate")
      return Response.json({ result, changes: { entities: [result] } });
    if (["habit.setDone", "habit.ensureLog", "habit.saveLog"].includes(action))
      return Response.json({ result: receipt, changes: await readLogChange(userId, result.id) });
    if (action === "time.done" || action === "time.move") {
      const habit = result.logId ? await readLogChange(userId, result.logId) : {};
      return Response.json({ result: { ok: true }, changes: { ...habit, slot: result.slot } });
    }
    if (action.startsWith("book.") && action !== "book.delete")
      return Response.json({ result: receipt, changes: await readBookChange(userId, result.id, action === "book.notes") });
    if (action === "link.add" || action === "link.remove") {
      const links = await db.entityLink.findMany({ where: { userId, sourceId: result.sourceId } });
      return Response.json({ result, changes: { linkSources: [result.sourceId], links } });
    }
    return Response.json({ result: receipt, changes: { snapshot: await readWorkspace(userId, true) } });
  } catch (error) {
    console.error("Could not read back workspace change", action, error instanceof Error ? error.name : "error");
    return Response.json({ result: receipt });
  }
}
