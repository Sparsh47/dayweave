import { Prisma } from "@prisma/client";
import { unzipSync, strFromU8 } from "fflate";
import { currentUser, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  InvalidBackup,
  readBackup,
  type BackupData,
} from "@/features/settings/backup";
import { markdownArchive } from "@/features/settings/markdown";

export const runtime = "nodejs";

async function exportWorkspace(userId: string) {
  const query = { where: { userId }, omit: { userId: true as const } };
  const [
    settings,
    entities,
    activities,
    logs,
    books,
    headings,
    rules,
    slots,
    templates,
    links,
  ] = await db.$transaction(
    [
      db.settings.findUnique({
        where: { userId },
        select: { preferences: true },
      }),
      db.entity.findMany(query),
      db.activity.findMany(query),
      db.habitLog.findMany(query),
      db.book.findMany(query),
      db.bookHeading.findMany(query),
      db.taskRule.findMany(query),
      db.timeSlot.findMany(query),
      db.dayTemplate.findMany(query),
      db.entityLink.findMany(query),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  return {
    format: "dayweave",
    version: 1,
    exportedAt: new Date().toISOString(),
    workspace: {
      settings: settings?.preferences || {},
      entities,
      activities,
      logs,
      books,
      headings,
      rules,
      slots,
      templates,
      links,
    },
  };
}

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  const format = new URL(request.url).searchParams.get("format") || "json";
  if (format !== "json" && format !== "markdown")
    return Response.json(
      { error: "Choose JSON or Markdown." },
      { status: 400 },
    );
  const backup = await exportWorkspace(user.id);
  const serialized = JSON.stringify(backup);
  const markdown = format === "markdown";
  const body = markdown
    ? Buffer.from(
        markdownArchive(readBackup(JSON.parse(serialized)), serialized),
      )
    : serialized;
  return new Response(body, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": markdown
        ? "application/zip"
        : "application/json;charset=utf-8",
      "Content-Disposition": `attachment; filename="dayweave-${backup.exportedAt.slice(0, 10)}.${markdown ? "zip" : "json"}"`,
    },
  });
}

async function restoreWorkspace(userId: string, data: BackupData) {
  const where = { userId };
  const owned = <T>(rows: T[]) => rows.map((row) => ({ ...row, userId }));
  await db.$transaction(
    async (tx) => {
      // Registry cascades remove its concrete entities and all their link edges.
      await tx.entity.deleteMany({ where });
      await tx.taskRule.deleteMany({ where });
      await tx.dayTemplate.deleteMany({ where });
      await tx.entity.createMany({ data: owned(data.entities) });
      await tx.activity.createMany({ data: owned(data.activities) });
      await tx.book.createMany({ data: owned(data.books) });
      await tx.habitLog.createMany({ data: owned(data.logs) });
      // A large insert may be chunked, so parents must already exist at each depth.
      for (const level of [1, 2, 3])
        await tx.bookHeading.createMany({
          data: owned(data.headings.filter((h) => h.level === level)),
        });
      await tx.taskRule.createMany({ data: owned(data.rules) });
      await tx.timeSlot.createMany({ data: owned(data.slots) });
      await tx.dayTemplate.createMany({ data: owned(data.templates) });
      await tx.entityLink.createMany({ data: owned(data.links) });
      await tx.settings.upsert({
        where,
        create: { userId, preferences: data.settings },
        update: { preferences: data.settings },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 120000,
    },
  );
}

async function readUpload(request: Request) {
  const configured = Number(process.env.BACKUP_MAX_BYTES);
  const maxBytes =
    Number.isSafeInteger(configured) && configured > 0
      ? configured
      : 128 * 1024 * 1024;
  const reader = request.body?.getReader();
  if (!reader) throw new InvalidBackup("Select a backup file.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxBytes) {
      await reader.cancel();
      throw new InvalidBackup(
        "This backup exceeds the configured BACKUP_MAX_BYTES.",
      );
    }
    chunks.push(value);
  }
  const contents = Buffer.concat(chunks);
  try {
    if (contents[0] === 0x50 && contents[1] === 0x4b) {
      let expectedSize: number | undefined;
      const selected = unzipSync(contents, {
        filter: (file) => {
          if (file.name !== "dayweave.json") return false;
          if (expectedSize !== undefined)
            throw new InvalidBackup(
              "The ZIP contains more than one dayweave.json.",
            );
          expectedSize = file.originalSize;
          if (file.compression === 0 && file.size !== file.originalSize)
            throw new InvalidBackup(
              "The JSON file has inconsistent size information.",
            );
          if (file.originalSize > maxBytes)
            throw new InvalidBackup(
              "The JSON backup exceeds the configured BACKUP_MAX_BYTES.",
            );
          return true;
        },
      });
      if (!selected["dayweave.json"])
        throw new InvalidBackup("The ZIP is missing dayweave.json.");
      if (selected["dayweave.json"].length !== expectedSize)
        throw new InvalidBackup("The JSON file is incomplete.");
      return JSON.parse(strFromU8(selected["dayweave.json"]));
    }
    return JSON.parse(contents.toString("utf8"));
  } catch (error) {
    if (error instanceof InvalidBackup) throw error;
    throw new InvalidBackup(
      "The selected file is not a readable Dayweave backup.",
    );
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json(
      { error: "Request origin mismatch." },
      { status: 403 },
    );
  const user = await currentUser();
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  try {
    const data = readBackup(await readUpload(request));
    await restoreWorkspace(user.id, data);
    return Response.json({ restored: data.entities.length });
  } catch (error) {
    if (error instanceof InvalidBackup)
      return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const message =
        error.code === "P2034"
          ? "The workspace changed during restore. Please retry."
          : "A record in the backup conflicts with the database. Your existing workspace was preserved.";
      return Response.json({ error: message }, { status: 409 });
    }
    throw error;
  }
}
