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
}, async (t) => {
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
    await t.test("daily entries work without habits, preserve both sides of conflicts and stay private", async () => {
      const { saveJournal } = await import("@/features/journal/server");
      const friend = await db.user.create({ data: { email: "other@example.test", passwordHash: "unused" } });
      const date = "2026-12-01";
      const text = "One line.\n".repeat(200);
      const first = await saveJournal(id, { date, text, previous: "" });
      assert.equal(first.conflict, false);
      const retry = await saveJournal(id, { date, text, previous: "" });
      assert.equal(retry.conflict, false);
      const preview = (await snapshot(id, date, true)).entities[0];
      assert.equal(preview.truncated, true);
      assert.equal(preview.summary, text.slice(0, 512));
      assert.equal((await snapshot(id, date)).entities[0].summary, text);
      const other = await saveJournal(friend.id, { date, text: "Separate", previous: "" });
      assert.notEqual(other.day.id, first.day.id);
      const writes = await Promise.all(["First", "Second"].map(value =>
        saveJournal(id, { date, text: value, previous: text })));
      assert.equal(writes.filter(w => w.conflict).length, 1);
      assert.equal(writes[0].day.summary, writes[1].day.summary);
      const cleared = await saveJournal(id, { date, text: "", previous: writes[0].day.summary });
      assert.equal(cleared.day.summary, "");
      assert.equal((await snapshot(friend.id, date)).entities[0].summary, "Separate");
    });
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
    await t.test("simultaneous check-in and first journal save share a single habit log", async () => {
      const target = { activityId: habit.id, date: "2026-12-16" };
      const notes = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Noticed" }] }] };
      const [checked, written] = await Promise.all([
        habitAction(id, "habit.setDone", { ...target, done: true }),
        habitAction(id, "habit.saveLog", { ...target, notes }),
      ]);
      assert.equal(checked.id, written.id);
      const rows = await db.habitLog.findMany({ where: { userId: id, ...target } });
      assert.equal(rows.length, 1);
      assert.equal(rows[0].done, true);
      assert.deepEqual(rows[0].notes, notes);
    });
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
    await t.test("counter updates leave the document and cover intact and reject stale counts", async () => {
      const previousReading = { readingUnit: "chapters", readingCompleted: 0, readingTotal: null };
      const reading = { ...previousReading, readingCompleted: 1, readingTotal: 4 };
      await bookAction(id, "book.update", { id: book.id, reading, previousReading }, true);
      await assert.rejects(bookAction(id, "book.update", {
        id: book.id, reading: { ...reading, readingCompleted: 2 }, previousReading,
      }, true), /another device/);
      const updated = (await snapshot(id, day)).books[0];
      assert.equal(updated.progress, 25);
      assert.equal(updated.cover, full.books[0].cover);
      assert.deepEqual(updated.notes, full.books[0].notes);
    });
    await t.test("bulk updates resolve forward links, move headings and preserve explicit links", async () => {
      const { linkAction } = await import("@/features/links/server");
      await linkAction(id, "link.add", { sourceId: "chapter", targetId: habit.id });
      const chapter = { type: "heading", attrs: { id: "chapter", level: 1 }, content: [{ type: "text", text: "Revised" }] };
      const section = { type: "heading", attrs: { id: "child", level: 2 } };
      const paragraph = { type: "paragraph", content: [{ type: "wikilink", attrs: { id: "child", label: "Section" } }] };
      const save = async (content: object[]) => {
        await bookAction(id, "book.notes", { id: book.id, notes: { type: "doc", content } }, true);
        return applyChange(data, await readBookChange(id, book.id, true));
      };
      data = await save([chapter, paragraph, section]);
      assert.equal(data.headings[1].parentId, "chapter");
      assert.equal(data.entities.find(e => e.id === "chapter")?.title, "Revised");
      assert.deepEqual(data.links.filter(l => l.sourceId === "chapter" && l.targetId === habit.id).map(l => l.origin), ["manual"]);
      const edge = data.links.find(l => l.sourceId === "chapter" && l.targetId === "child");
      assert.ok(edge);
      data = await save([section, chapter, paragraph]);
      assert.equal(data.headings[0].id, "child");
      assert.equal(data.headings[0].parentId, null);
      assert.ok(data.links.some(l => l.id === edge.id));
    });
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
