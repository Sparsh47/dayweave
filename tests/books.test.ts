import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeHeadings,
  outline,
  type DocNode,
} from "../src/features/books/document";

const text = (value: string): DocNode => ({ type: "text", text: value });
const paragraph = (value: string): DocNode => ({
  type: "paragraph",
  content: [text(value)],
});
const heading = (value: string, level: number, id?: string): DocNode => ({
  type: "heading",
  attrs: { level, id },
  content: [text(value)],
});

test("renaming and moving headings keeps existing valid identities; pasted duplicates get fresh IDs", () => {
  const doc: DocNode = {
    type: "doc",
    content: [
      heading("Renamed", 2, "a"),
      heading("Copied", 2, "a"),
      heading("New", 3),
    ],
  };
  let n = 0;
  const normalized = normalizeHeadings(doc, () => "new-" + ++n);
  assert.deepEqual(
    outline(normalized).map((h) => h.id),
    ["a", "new-1", "new-2"],
  );
});

test("outline uses the nearest ancestor, explicit summary and first bullet fallback", () => {
  const doc: DocNode = {
    type: "doc",
    content: [
      heading("Methods", 1, "a"),
      paragraph("First thought"),
      { type: "summary", content: [paragraph("Best summary")] },
      heading("Practice", 3, "b"),
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph("One small step")] },
          { type: "listItem", content: [paragraph("Another point")] },
        ],
      },
      heading("A second idea", 2, "c"),
      paragraph("New paragraph"),
      heading("Review", 1, "d"),
    ],
  };
  assert.deepEqual(
    outline(doc).map(({ id, parentId, summary }) => [id, parentId, summary]),
    [
      ["a", null, "Best summary"],
      ["b", "a", "One small step"],
      ["c", "a", "New paragraph"],
      ["d", null, ""],
    ],
  );
});

test("chapter and page counts determine reading percentage and completion", async () => {
  const { trackedReading, validateCounts } = await import("../src/features/books/progress");
  assert.deepEqual(trackedReading(0, 10, "Queued"), { progress: 0, status: "Queued" });
  assert.deepEqual(trackedReading(3, 10, "Queued"), { progress: 30, status: "Reading" });
  assert.deepEqual(trackedReading(999, 1000, "Completed"), { progress: 99, status: "Reading" });
  assert.deepEqual(trackedReading(1000, 1000, "Reading"), { progress: 100, status: "Completed" });
  for (const [readingCompleted, readingTotal] of [[-1, 10], [4, 3], [1.5, 10], [1, null], [0, 0]] as const)
    assert.throws(() => validateCounts({ readingUnit: "pages", readingTotal, readingCompleted }));
});
