import { db } from "@/lib/db";
import { ensureDateEntity } from "@/features/habits/server";
import { validDateKey } from "@/features/timetable/engine";

// The date already has a unique identity per user, a searchable text field,
// backlinks and its own Markdown page in exports.
export async function saveJournal(userId: string, payload: Record<string, unknown>) {
  const { date, text, previous } = payload;
  if (!validDateKey(date) || typeof text !== "string" || typeof previous !== "string")
    throw new Error("Choose a date and enter some text.");
  if (text.length > 100000) throw new Error("Keep this entry under 100,000 characters.");

  // Once an entry exists, compare and write in one statement. PostgreSQL
  // rechecks the previous text after waiting for any concurrent writer.
  if (previous !== "") {
    const where = { userId, kind: "date", date };
    const [day] = await db.entity.updateManyAndReturn({
      where: { ...where, summary: previous }, data: { summary: text },
    });
    if (day) return { day, conflict: false };
    const saved = await db.entity.findFirst({ where });
    if (!saved) throw new Error("This day was removed. Reopen your workspace.");
    return { day: saved, conflict: saved.summary !== text };
  }

  return db.$transaction(async tx => {
    // This takes the same per-user, per-day lock used by check-ins and scheduling.
    const day = await ensureDateEntity(tx, userId, date);
    if (day.summary === text) return { day, conflict: false };
    if (day.summary !== previous) return { day, conflict: true };
    const updated = await tx.entity.update({
      where: { id: day.id, userId },
      data: { summary: text },
    });
    return { day: updated, conflict: false };
  });
}
