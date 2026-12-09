import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { readBackup } from "@/features/settings/backup";
import { markdownArchive } from "@/features/settings/markdown";

const timestamp = "2024-02-29T12:30:00.000Z";
function backup() {
  return {
    format: "dayweave",
    version: 1,
    workspace: {
      settings: { theme: "paper" },
      activities: [],
      books: [],
      logs: [],
      headings: [],
      rules: [],
      slots: [],
      templates: [],
      entities: ["2024-02-28", "2024-02-29"].map((date, index) => ({
        id: `date-${index}`,
        kind: "date",
        title: `Journal ${date}`,
        summary: "",
        date,
        createdAt: timestamp,
        updatedAt: timestamp,
      })),
      links: [
        {
          id: "edge",
          sourceId: "date-1",
          targetId: "date-0",
          origin: "manual",
          createdAt: timestamp,
        },
      ],
    },
  };
}

test("Markdown archive includes matching lossless backup, linked pages and backlinks", () => {
  const source = backup();
  const serialized = JSON.stringify(source);
  const files = unzipSync(markdownArchive(readBackup(source), serialized));
  assert.deepEqual(JSON.parse(strFromU8(files["dayweave.json"])), source);
  const [earlier, later] = Object.keys(files)
    .filter((path) => path.startsWith("Dates/"))
    .sort();
  assert.ok(
    strFromU8(files[earlier]).includes(
      `## Backlinks\n\n- [Journal 2024-02-29](<../${later}>)`,
    ),
  );
  assert.ok(
    strFromU8(files[later]).includes(
      `## Linked items\n\n- [Journal 2024-02-28](<../${earlier}>)`,
    ),
  );
});

test("restore rejects missing destinations and malformed civil dates", () => {
  const dangling = backup();
  dangling.workspace.links[0].targetId = "outside-this-workspace";
  assert.throws(() => readBackup(dangling), /outside this backup/);
  const badDate = backup();
  badDate.workspace.entities[0].date = "2023-02-29";
  assert.throws(() => readBackup(badDate), /calendar date/);
});

test("restore preserves old reading percentages and recalculates tracked books from counts", () => {
  const source = backup();
  const book = { id: "book", title: "Reading log", author: "", status: "Reading", progress: 37,
    cover: null, tags: [], notes: { type: "doc", content: [] }, layout: {}, createdAt: timestamp, updatedAt: timestamp };
  const workspace = { ...source.workspace, books: [book], entities: [...source.workspace.entities,
    { id: book.id, kind: "book", title: book.title, summary: "", date: null, createdAt: timestamp, updatedAt: timestamp }] };
  function restore(fields: Record<string, unknown>) {
    return readBackup({ ...source, workspace: { ...workspace, books: [{ ...book, ...fields }] } }).books[0];
  }
  assert.equal(restore({}).progress, 37);
  assert.equal(restore({}).readingTotal, null);
  const tracked = restore({ readingTotal: 300, readingCompleted: 300, readingUnit: "pages" });
  assert.equal(tracked.progress, 100);
  assert.equal(tracked.status, "Completed");
  assert.throws(() => restore({ readingTotal: 3, readingCompleted: 4 }), /between zero and the total/);
});
