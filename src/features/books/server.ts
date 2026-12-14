import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { syncBookLinks } from "@/features/links/server";
import {
  normalizeHeadings,
  outline,
  plainText,
  type DocNode,
  type Layout,
} from "./document";

import { sameCounts, trackedReading, validateCounts, type ReadingCounts } from "./progress";

const statuses = new Set(["Reading", "Completed", "Queued"]);
const json = (value: unknown) => value as Prisma.InputJsonValue;

function metadata(payload: Record<string, unknown>) {
  const title = String(payload.title || "").trim();
  if (!title || title.length > 300)
    throw new Error("Enter a book title of up to 300 characters.");
  const author = String(payload.author || "")
    .trim()
    .slice(0, 300);
  const status = String(payload.status || "Reading");
  if (!statuses.has(status)) throw new Error("Choose a reading status.");
  const cover = String(payload.cover || "").trim() || null;
  if (
    cover &&
    !/^https?:\/\//i.test(cover) &&
    !/^data:image\/(png|jpeg|webp|gif);base64,[a-z\d+/=]+$/i.test(cover)
  ) {
    throw new Error("Choose an image file or an http(s) cover address.");
  }
  const tags = Array.isArray(payload.tags)
    ? [
        ...new Set(
          payload.tags
            .map((t) => String(t).trim().slice(0, 80))
            .filter(Boolean),
        ),
      ].slice(0, 30)
    : [];
  return { title, author, status, cover, tags };
}

type StoredReading = ReadingCounts & { progress: number; status: string };

function readingFields(payload: Record<string, unknown>, status: string, previous?: StoredReading) {
  const defaults = { readingUnit: "chapters", readingCompleted: 0, readingTotal: null };
  const input = payload.reading === undefined ? previous ?? defaults : payload.reading;
  if (!input || typeof input !== "object") throw new Error("Invalid reading counts.");
  const { readingUnit, readingTotal, readingCompleted } = input as ReadingCounts;
  const counts = { readingUnit, readingTotal, readingCompleted };
  validateCounts(counts);
  if (previous && payload.reading !== undefined && !sameCounts(counts, previous)) {
    const expected = payload.previousReading as ReadingCounts | undefined;
    if (!expected || !sameCounts(previous, expected))
      throw new Error("Reading changed on another device. Reopen the book and try again.");
    if (previous.readingTotal !== null && readingTotal === null)
      throw new Error("Enter a total for this book.");
  }
  if (readingTotal !== null)
    return { ...counts, ...trackedReading(readingCompleted, readingTotal, status) };
  // Books saved before count tracking retain their original percentage.
  let progress = previous?.progress ?? 0;
  if (previous?.status !== status) {
    if (status === "Completed") progress = 100;
    else if (previous?.status === "Completed") progress = 0;
  }
  return { ...counts, progress, status };
}

function readLayout(input: Layout, valid: Set<string>): Layout {
  const positions: NonNullable<Layout["positions"]> = {};
  for (const [id, pos] of Object.entries(input.positions || {})) {
    if (valid.has(id) && Number.isFinite(pos?.x) && Number.isFinite(pos?.y))
      positions[id] = { x: pos.x, y: pos.y };
  }
  return {
    direction: input.direction === "LR" ? "LR" : "TB",
    positions,
    collapsed: [
      ...new Set(
        Array.isArray(input.collapsed)
          ? input.collapsed.filter((id) => valid.has(id))
          : [],
      ),
    ],
  };
}

export async function bookAction(
  userId: string,
  action: string,
  payload: Record<string, any>,
  compact = false,
) {
  const select = compact ? { id: true } : undefined;
  if (action === "book.create") {
    const values = metadata(payload);
    return db.$transaction(async (tx) => {
      const entity = await tx.entity.create({
        data: {
          userId,
          kind: "book",
          title: values.title,
          summary: [values.author, ...values.tags].join(" "),
        },
      });
      return tx.book.create({ select, data: { id: entity.id, userId, ...values, ...readingFields(payload, values.status) } });
    });
  }
  const id = String(payload.id || "");
  return db.$transaction(
    async (tx) => {
      // Serialize document/graph edits with metadata changes so that search and graph indexes agree.
      const [owned] = await tx.$queryRaw<StoredReading[]>`
        SELECT "readingCompleted", "readingTotal", "readingUnit", progress, status
        FROM "Book" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
      if (!owned) throw new Error("Book not found.");
      if (action === "book.update") {
        // A counter check-in shouldn't read or rewrite a cover or a document.
        if (payload.reading && Object.keys(payload).every(key => ["id", "reading", "previousReading"].includes(key))) {
          return tx.book.update({
            select, where: { id }, data: readingFields(payload, owned.status, owned),
          });
        }
        const book = await tx.book.findUniqueOrThrow({ where: { id } });
        const values = metadata({ ...book, ...payload });
        await tx.entity.update({
          where: { id },
          data: {
            title: values.title,
            summary: [
              values.author,
              ...values.tags,
              plainText(book.notes as DocNode),
            ].join(" "),
          },
        });
        return tx.book.update({ select, where: { id }, data: { ...values, ...readingFields(payload, values.status, book) } });
      }
      const existing = await tx.bookHeading.findMany({
        where: { userId, bookId: id },
        select: { id: true },
      });
      if (action === "book.delete") {
        await tx.entity.deleteMany({
          where: { userId, id: { in: existing.map((h) => h.id) } },
        });
        return tx.entity.delete({ where: { id } });
      }
      if (action === "book.layout") {
        return tx.book.update({
          select,
          where: { id },
          data: {
            layout: json(
              readLayout(
                payload.layout || {},
                new Set(existing.map((h) => h.id)),
              ),
            ),
          },
        });
      }
      if (action !== "book.notes") throw new Error("Unknown book action.");
      if (
        payload.notes?.type !== "doc" ||
        !Array.isArray(payload.notes.content)
      )
        throw new Error("Invalid notes document.");
      const doc = normalizeHeadings(payload.notes, randomUUID);
      const items = outline(doc);
      const keep = new Set(items.map((h) => h.id));
      const oldIds = new Set(existing.map((h) => h.id));
      const removed = existing.filter((h) => !keep.has(h.id)).map((h) => h.id);
      // Reserve new identities first. A collision with another book or account
      // must fail before updating the graph or resolving forward references.
      const headings = items.map(({ blocks, ...fields }) => ({
        ...fields, search: plainText({ type: "doc", content: blocks }),
      }));
      const created = headings.filter(h => !oldIds.has(h.id));
      if (created.length) {
        await tx.entity.createMany({ data: created.map(h => ({
          id: h.id, userId, kind: "heading", title: h.title, summary: h.search,
        })) });
      }
      // Send the outline as a set. PostgreSQL skips unchanged search and graph
      // rows, so editing one paragraph doesn't rewrite every chapter.
      if (headings.length) {
        const rows = JSON.stringify(headings);
        if (existing.length) await tx.$executeRaw`
          UPDATE "Entity" e SET title = h.title, summary = h.search, "updatedAt" = CURRENT_TIMESTAMP
          FROM jsonb_to_recordset(${rows}::jsonb) h(id text, title text, search text)
          WHERE e.id = h.id AND e."userId" = ${userId} AND e.kind = 'heading'
            AND (e.title, e.summary) IS DISTINCT FROM (h.title, h.search)`;
        await tx.$executeRaw`
          INSERT INTO "BookHeading" AS b (id, "userId", "bookId", title, summary, level, "parentId", position)
          SELECT h.id, ${userId}, ${id}, h.title, h.summary, h.level, h."parentId", h.position
          FROM jsonb_to_recordset(${rows}::jsonb) h(id text, title text, summary text, level int, "parentId" text, position int)
          ON CONFLICT (id) DO UPDATE SET title = excluded.title, summary = excluded.summary,
            level = excluded.level, "parentId" = excluded."parentId", position = excluded.position
          WHERE b."userId" = ${userId} AND b."bookId" = ${id}
            AND (b.title, b.summary, b.level, b."parentId", b.position) IS DISTINCT FROM
                (excluded.title, excluded.summary, excluded.level, excluded."parentId", excluded.position)`;
      }
      if (removed.length)
        await tx.entity.deleteMany({ where: { userId, id: { in: removed } } });
      await syncBookLinks(tx, userId, id, doc, items);
      const book = await tx.book.findUniqueOrThrow({
        where: { id }, select: { author: true, tags: true, layout: true },
      });
      await tx.entity.update({
        where: { id },
        data: {
          summary: [book.author, ...book.tags, plainText(doc)].join(" "),
        },
      });
      return tx.book.update({
        select,
        where: { id },
        data: {
          notes: json(doc),
          layout: json(readLayout(book.layout as Layout, keep)),
        },
      });
    },
    { timeout: 30000 },
  );
}
