import { currentUser, sameOrigin } from "@/lib/auth";
import { snapshot } from "@/lib/snapshot";
import { db } from "@/lib/db";
import { readPreferences } from "@/lib/preferences";
import { validDateKey } from "@/features/timetable/engine";
import { timetableAction } from "@/features/timetable/server";
import { habitAction } from "@/features/habits/server";
import { bookAction } from "@/features/books/server";
import { linkAction } from "@/features/links/server";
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
  try {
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
      return Response.json(result.preferences);
    }
    if (action === "sample.add")
      return Response.json(await addSampleDay(user.id, payload.date));
    const run = (
      {
        habit: habitAction,
        time: timetableAction,
        book: bookAction,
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
    return Response.json((await run(user.id, action, payload)) ?? { ok: true });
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
