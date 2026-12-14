import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { applyChange } from "@/lib/workspace-changes";

const database = process.env.DAYWEAVE_TEST_POSTGRES_URL;
test("compact snapshots and confirmed changes agree across recurring tasks, check-ins and book edits", {
  skip: !database && "Requires a local PostgreSQL test database.",
}, async () => {
  const schema = "dayweave_changes_" + randomUUID().replaceAll("-", "");
  const url = new URL(database!);
  url.searchParams.set("schema", schema);
  const admin = new PrismaClient({ datasourceUrl: database });
  await admin.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
  process.env.DATABASE_URL = url.href;
  const { db } = await import("@/lib/db");
  try {
    execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"]);
    const { snapshot, readBookChange, readLogChange } = await import("@/lib/snapshot");
    const { bookAction } = await import("@/features/books/server");
    const { habitAction } = await import("@/features/habits/server");
    const { timetableAction } = await import("@/features/timetable/server");
    const { id } = await db.user.create({ data: { email: "sample@example.test", passwordHash: "unused" } });
    const day = "2026-12-14";
    const habit = await habitAction(id, "habit.saveActivity", { name: "Take notes" });
    await timetableAction(id, "time.create", {
      date: "2026-12-13", title: "Review", startMinute: 480, duration: 30,
      recurrence: { type: "daily" }, activityId: habit.id,
    });
    let data = await snapshot(id, day, true);
    const slot = data.slots.find(s => s.date === day)!;
    const completed = await timetableAction(id, "time.done", { id: slot.id, done: true });
    assert.ok(completed && "logId" in completed && completed.logId);
    const log = await readLogChange(id, completed.logId);
    data = applyChange(data, { ...log, slot: JSON.parse(JSON.stringify(completed.slot)) });
    assert.equal(data.logs[0].done, true);
    assert.equal(data.slots.find(s => s.date === day)?.done, true);
    const book = await bookAction(id, "book.create", { title: "Read", cover: "data:image/png;base64,YQ==" });
    const notes = { type: "doc", content: [
      { type: "heading", attrs: { id: "chapter", level: 1 }, content: [{ type: "text", text: "Chapter 1" }] },
      { type: "paragraph", content: [
        { type: "text", text: "writing ".repeat(3000) },
        { type: "wikilink", attrs: { id: habit.id, label: "Take notes" } },
      ] },
    ] };
    await bookAction(id, "book.notes", { id: book.id, notes });
    data = applyChange(data, await readBookChange(id, book.id, true));
    assert.equal(data.headings.length, 1);
    assert.equal(data.books[0].notes, null);
    assert.match(data.books[0].cover!, /^\/api\/workspace\/document/);
    assert.ok(data.links.some(link => link.sourceId === "chapter" && link.targetId === habit.id));
    const full = await snapshot(id, day);
    assert.deepEqual(full.books[0].notes, notes);
    assert.equal(full.books[0].cover, "data:image/png;base64,YQ==");
    await bookAction(id, "book.notes", { id: book.id, notes: { type: "doc", content: [] } });
    data = applyChange(data, await readBookChange(id, book.id, true));
    assert.equal(data.headings.length, 0);
    assert.equal(data.entities.some(row => row.id === "chapter"), false);
    assert.equal(data.links.some(link => link.sourceId === "chapter"), false);
  } finally {
    await db.$disconnect();
    await admin.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
    await admin.$disconnect();
  }
});
