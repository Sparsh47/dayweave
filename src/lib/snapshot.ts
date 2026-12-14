import { Prisma } from "@prisma/client";
import { db } from "./db";
import { readPreferences } from "./preferences";
import type { WorkspaceChange } from "./workspace-changes";
import type { WorkspaceData } from "./workspace-data";
import { materializeDay } from "@/features/timetable/server";
import { occursOn, validDateKey, type Recurrence } from "@/features/timetable/engine";
import { ensureDateEntity } from "@/features/habits/server";

// Keep small notes immediately editable. Defer large documents and inline cover
// images until their editor or image is actually visible.
const smallNotes = Prisma.sql`CASE WHEN octet_length(notes::text) <= 16384 THEN notes END AS notes`;
const bookFields = Prisma.sql`id, "userId", title, author, status, progress, tags, layout,
  "readingUnit", "readingTotal", "readingCompleted", "createdAt", "updatedAt",
  CASE WHEN cover LIKE 'data:%' THEN '/api/workspace/document?kind=cover&id=' ||
    encode(convert_to(id, 'UTF8'), 'hex') || '&v=' || md5(cover) ELSE cover END AS cover,
  ${smallNotes}`;
const logFields = Prisma.sql`id, "userId", "activityId", date, done, "createdAt", "updatedAt", ${smallNotes}`;
const slotFields = Prisma.sql`id, "userId", "ruleId", date, title, category, "startMinute", duration,
  done, "activityId", "bookId", "createdAt", "updatedAt", ${smallNotes}`;
const entityFields = Prisma.sql`id, "userId", kind, title, date, "createdAt", "updatedAt",
  CASE WHEN kind = 'log' THEN summary WHEN kind = 'date' THEN left(summary, 512) ELSE left(summary, 180) END AS summary,
  (kind = 'date' AND length(summary) > 512) AS truncated`;

// One statement gives every collection the same PostgreSQL read snapshot.
// Keep the complete representation for callers of the original workspace API.
export async function readWorkspace(userId: string, compact: boolean) {
  const all = Prisma.sql`*`;
  const [data] = await db.$queryRaw<WorkspaceData[]>`
    SELECT
      (SELECT preferences FROM "Settings" WHERE "userId" = ${userId}) AS settings,
      COALESCE((SELECT json_agg(a ORDER BY position) FROM "Activity" a WHERE "userId" = ${userId}), '[]') AS activities,
      COALESCE((SELECT json_agg(l ORDER BY date) FROM
        (SELECT ${compact ? logFields : all} FROM "HabitLog" WHERE "userId" = ${userId}) l), '[]') AS logs,
      COALESCE((SELECT json_agg(b ORDER BY "updatedAt" DESC) FROM
        (SELECT ${compact ? bookFields : all} FROM "Book" WHERE "userId" = ${userId}) b), '[]') AS books,
      COALESCE((SELECT json_agg(h ORDER BY position) FROM "BookHeading" h WHERE "userId" = ${userId}), '[]') AS headings,
      COALESCE((SELECT json_agg(r) FROM "TaskRule" r WHERE "userId" = ${userId}), '[]') AS rules,
      COALESCE((SELECT json_agg(s ORDER BY date, "startMinute") FROM
        (SELECT ${compact ? slotFields : all} FROM "TimeSlot" WHERE "userId" = ${userId}) s), '[]') AS slots,
      COALESCE((SELECT json_agg(t) FROM "DayTemplate" t WHERE "userId" = ${userId}), '[]') AS templates,
      COALESCE((SELECT json_agg(e ORDER BY "updatedAt" DESC) FROM
        (SELECT ${compact ? entityFields : all} FROM "Entity" WHERE "userId" = ${userId}) e), '[]') AS entities,
      COALESCE((SELECT json_agg(l) FROM "EntityLink" l WHERE "userId" = ${userId}), '[]') AS links`;
  data.settings = readPreferences(data.settings);
  return data;
}

export async function snapshot(userId: string, date: string, compact = false) {
  if (!validDateKey(date)) throw new Error("Choose a valid calendar day.");
  const data = await readWorkspace(userId, compact);
  const present = new Set(data.slots.filter(s => s.date === date).map(s => s.ruleId));
  const missing = data.rules.some(rule => !rule.archived && !present.has(rule.id)
    && occursOn(rule.startDate, rule.recurrence as Recurrence, date));
  if (missing) {
    // Only acquire the schedule lock on days with an unmaterialized occurrence.
    await materializeDay(userId, date);
    return readWorkspace(userId, compact);
  }
  if (!data.entities.some(e => e.kind === "date" && e.date === date)) {
    const day = await db.$transaction(tx => ensureDateEntity(tx, userId, date));
    data.entities.unshift({ ...day, createdAt: day.createdAt.toISOString(), updatedAt: day.updatedAt.toISOString() });
  }
  return data;
}

export async function readLogChange(userId: string, id: string) {
  const [change] = await db.$queryRaw<WorkspaceChange[]>`
    SELECT row_to_json(l) AS log,
      (SELECT json_agg(e) FROM (SELECT ${entityFields} FROM "Entity"
        WHERE "userId" = ${userId} AND (id = l.id OR (kind = 'date' AND date = l.date))) e) AS entities,
      ARRAY[l.id] AS "linkSources",
      COALESCE((SELECT json_agg(k) FROM "EntityLink" k
        WHERE k."userId" = ${userId} AND k."sourceId" = l.id), '[]') AS links
    FROM (SELECT ${logFields} FROM "HabitLog" WHERE id = ${id} AND "userId" = ${userId}) l`;
  return change;
}

export async function readBookChange(userId: string, id: string, includeHeadings: boolean) {
  const [change] = await db.$queryRaw<WorkspaceChange[]>`
    WITH headings AS (
      SELECT * FROM "BookHeading" WHERE "userId" = ${userId} AND "bookId" = ${id} AND ${includeHeadings}
    ), sources AS (SELECT ${id}::text AS id UNION ALL SELECT id FROM headings)
    SELECT row_to_json(b) AS book,
      COALESCE((SELECT json_agg(h ORDER BY position) FROM headings h), '[]') AS headings,
      (SELECT json_agg(e) FROM (SELECT ${entityFields} FROM "Entity"
        WHERE "userId" = ${userId} AND id IN (SELECT id FROM sources)) e) AS entities,
      ARRAY(SELECT id FROM sources) AS "linkSources",
      COALESCE((SELECT json_agg(k) FROM "EntityLink" k WHERE k."userId" = ${userId}
        AND k."sourceId" IN (SELECT id FROM sources)), '[]') AS links
    FROM (SELECT ${bookFields} FROM "Book" WHERE id = ${id} AND "userId" = ${userId}) b`;
  if (change && !includeHeadings) delete change.headings;
  return change;
}
