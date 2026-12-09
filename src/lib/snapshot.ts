import { db } from "./db";
import { readPreferences } from "./preferences";
import { materializeDay } from "@/features/timetable/server";
import { ensureDateEntity } from "@/features/habits/server";

export async function snapshot(userId: string, date: string) {
  await materializeDay(userId, date);
  await db.$transaction((tx) => ensureDateEntity(tx, userId, date));
  const where = { userId };
  const [
    preferences,
    activities,
    logs,
    books,
    headings,
    rules,
    slots,
    templates,
    entities,
    links,
  ] = await db.$transaction([
    db.settings.findUnique({ where }),
    db.activity.findMany({ where, orderBy: { position: "asc" } }),
    db.habitLog.findMany({ where, orderBy: { date: "asc" } }),
    db.book.findMany({ where, orderBy: { updatedAt: "desc" } }),
    db.bookHeading.findMany({ where, orderBy: { position: "asc" } }),
    db.taskRule.findMany({ where }),
    db.timeSlot.findMany({
      where,
      orderBy: [{ date: "asc" }, { startMinute: "asc" }],
    }),
    db.dayTemplate.findMany({ where }),
    db.entity.findMany({ where, orderBy: { updatedAt: "desc" } }),
    db.entityLink.findMany({ where }),
  ]);
  return {
    settings: readPreferences(preferences?.preferences),
    activities,
    logs,
    books,
    headings,
    rules,
    slots,
    templates,
    entities,
    links,
  };
}
