import { createHash } from "node:crypto";
import { Prisma, type HabitLog } from "@prisma/client";
import { format, parseISO } from "date-fns";
import { db } from "@/lib/db";
import { syncInlineLinks } from "@/features/links/server";
import { docText, validDate } from "./calendar";

type Tx = Prisma.TransactionClient;

function stableId(kind: string, ...values: string[]) {
  return (
    kind +
    "_" +
    createHash("sha256")
      .update(JSON.stringify(values))
      .digest("hex")
      .slice(0, 32)
  );
}

function checkDate(date: unknown): asserts date is string {
  if (!validDate(date)) throw new Error("Choose a valid calendar date.");
}

function requiredText(value: unknown, max: number, label: string) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new Error(`Enter a ${label} (up to ${max} characters).`);
  return value.trim();
}

async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))::text`;
}

export async function ensureDateEntity(tx: Tx, userId: string, date: string) {
  checkDate(date);
  const id = stableId("date", userId, date);
  await lock(tx, id);
  const existing = await tx.entity.findFirst({
    where: { userId, kind: "date", date },
  });
  if (existing) return existing;
  return tx.entity.create({
    data: {
      id,
      userId,
      kind: "date",
      date,
      title: format(parseISO(date), "EEEE, MMMM d, yyyy"),
    },
  });
}

async function getActivity(tx: Tx, userId: string, id: string) {
  if (typeof id !== "string") throw new Error("Choose a habit.");
  const activity = await tx.activity.findFirst({ where: { id, userId } });
  if (!activity) throw new Error("Habit not found.");
  return activity;
}

export async function ensureHabitLog(
  tx: Tx,
  userId: string,
  activityId: string,
  date: string,
  done?: boolean,
) {
  checkDate(date);
  if (typeof activityId !== "string") throw new Error("Choose a habit.");
  // Existing check-ins and journal writes change independent columns.
  const where = { activityId_date: { activityId, date }, userId };
  const existingLog = (log: HabitLog) => done === undefined ? log :
    tx.habitLog.update({ where: { id: log.id, userId }, data: { done } });
  const known = await tx.habitLog.findUnique({ where });
  if (known) return existingLog(known);
  const activity = await getActivity(tx, userId, activityId);
  // The date lock serializes all creations on that day. Check again in case
  // another transaction inserted this log while we were waiting.
  await ensureDateEntity(tx, userId, date);
  const existing = await tx.habitLog.findUnique({ where });
  if (existing) return existingLog(existing);
  const id = stableId("log", userId, activityId, date);
  await tx.entity.create({
    data: {
      id,
      userId,
      kind: "log",
      date,
      title: `${activity.name} · ${date}`,
    },
  });
  return tx.habitLog.create({ data: { id, userId, date, activityId, done } });
}

export async function setHabitCompletion(
  tx: Tx,
  userId: string,
  activityId: string,
  date: string,
  done: boolean,
) {
  if (typeof done !== "boolean") throw new Error("Choose a completion state.");
  return ensureHabitLog(tx, userId, activityId, date, done);
}

export async function habitAction(
  userId: string,
  action: string,
  payload: any,
) {
  return db.$transaction(async (tx) => {
    if (action === "habit.ensureDate")
      return ensureDateEntity(tx, userId, payload.date);
    if (action === "habit.ensureLog")
      return ensureHabitLog(tx, userId, payload.activityId, payload.date);
    if (action === "habit.setDone")
      return setHabitCompletion(
        tx,
        userId,
        payload.activityId,
        payload.date,
        payload.done,
      );
    if (action === "habit.saveLog") {
      const { notes } = payload;
      if (notes?.type !== "doc" || !Array.isArray(notes.content))
        throw new Error("Invalid journal document.");
      const log = await ensureHabitLog(
        tx,
        userId,
        payload.activityId,
        payload.date,
      );
      await tx.entity.update({
        where: { id: log.id },
        data: { summary: docText(notes) },
      });
      await syncInlineLinks(tx, userId, log.id, notes);
      return tx.habitLog.update({ where: { id: log.id }, data: { notes } });
    }
    if (action === "habit.saveActivity") {
      const name = requiredText(payload.name, 120, "habit name");
      const category = requiredText(
        payload.category || "Personal",
        60,
        "category",
      );
      const icon = requiredText(payload.icon || "circle", 40, "habit icon");
      const color = payload.color || "#39816B";
      const target = payload.target ?? 20;
      if (
        !/^#[\da-f]{6}$/i.test(color) ||
        !Number.isInteger(target) ||
        target < 1 ||
        target > 31
      )
        throw new Error("Choose a color and a target of 1–31 days.");
      const fields = { name, category, icon, color, target };
      if (payload.id) {
        const existing = await getActivity(tx, userId, payload.id);
        await tx.entity.update({
          where: { id: existing.id },
          data: { title: name, summary: category },
        });
        if (existing.name !== name) {
          await tx.$executeRaw`UPDATE "Entity" AS e SET title = ${name} || ' · ' || l.date, "updatedAt" = NOW() FROM "HabitLog" AS l WHERE e.id = l.id AND l."activityId" = ${existing.id} AND l."userId" = ${userId}`;
        }
        return tx.activity.update({ where: { id: existing.id }, data: fields });
      }
      await lock(tx, "activity-order:" + userId);
      const last = await tx.activity.aggregate({
        where: { userId },
        _max: { position: true },
      });
      const entity = await tx.entity.create({
        data: { userId, kind: "activity", title: name, summary: category },
      });
      return tx.activity.create({
        data: {
          id: entity.id,
          userId,
          ...fields,
          position: (last._max.position ?? -1) + 1,
        },
      });
    }
    if (action === "habit.archive") {
      const a = await getActivity(tx, userId, payload.id);
      if (typeof payload.archived !== "boolean")
        throw new Error("Invalid archive state.");
      return tx.activity.update({
        where: { id: a.id },
        data: { archived: payload.archived },
      });
    }
    if (action === "habit.reorder") {
      if (payload.direction !== 1 && payload.direction !== -1)
        throw new Error("Choose a move direction.");
      await lock(tx, "activity-order:" + userId);
      const rows = await tx.activity.findMany({
        where: { userId, archived: false },
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true, position: true },
      });
      const index = rows.findIndex((r) => r.id === payload.id);
      if (index < 0) throw new Error("Habit not found.");
      const to = index + payload.direction;
      if (to >= 0 && to < rows.length) {
        [rows[index], rows[to]] = [rows[to], rows[index]];
        for (const [position, row] of rows.entries())
          if (row.position !== position)
            await tx.activity.update({
              where: { id: row.id },
              data: { position },
            });
      }
      return { id: payload.id };
    }
    throw new Error("Unknown habit action.");
  });
}
