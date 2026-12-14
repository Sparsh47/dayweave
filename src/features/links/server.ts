import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { DocNode, OutlineItem } from "@/features/books/document";

type DocumentNode = { type?: unknown; attrs?: { id?: unknown }; content?: unknown[] };

function mentionedIds(document: unknown) {
  const ids = new Set<string>();
  const pending: unknown[] = [document];
  while (pending.length) {
    const node = pending.pop() as DocumentNode | undefined;
    if (!node || typeof node !== "object") continue;
    if (node.type === "wikilink" && typeof node.attrs?.id === "string") ids.add(node.attrs.id);
    if (Array.isArray(node.content)) for (const child of node.content) pending.push(child);
  }
  return [...ids];
}

/** Keep inline mentions and explicit links independently removable. */
export async function syncInlineLinks(tx: Prisma.TransactionClient, userId: string, sourceId: string, document: unknown) {
  const source = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Entity" WHERE id = ${sourceId} AND "userId" = ${userId} FOR UPDATE`;
  if (!source.length) throw new Error("The source item no longer exists.");
  await reconcileLinks(tx, userId, new Map([[sourceId, mentionedIds(document)]]));
}

// The caller holds the parent book lock and has already created each heading.
export async function syncBookLinks(
  tx: Prisma.TransactionClient, userId: string, id: string, doc: DocNode, headings: OutlineItem[],
) {
  const mentions = new Map([[id, mentionedIds(doc)]]);
  for (const h of headings) mentions.set(h.id, mentionedIds({ content: h.blocks }));
  await reconcileLinks(tx, userId, mentions);
}

async function reconcileLinks(tx: Prisma.TransactionClient, userId: string, mentions: Map<string, string[]>) {
  const where = { userId, origin: "inline", sourceId: { in: [...mentions.keys()] } };
  const targets = new Set(Array.from(mentions.values()).flat());
  if (!targets.size) {
    await tx.entityLink.deleteMany({ where });
    return;
  }
  const valid = new Set((await tx.entity.findMany({
    where: { userId, id: { in: [...targets] } }, select: { id: true },
  })).map(row => row.id));
  const desired = new Map([...mentions].map(([source, ids]) =>
    [source, new Set(ids.filter(id => id !== source && valid.has(id)))] as const));
  const existing = await tx.entityLink.findMany({
    where, select: { id: true, sourceId: true, targetId: true },
  });
  const removed: string[] = [];
  // Keep matching edges (including their IDs), leaving just additions in desired.
  for (const edge of existing) {
    if (!desired.get(edge.sourceId)?.delete(edge.targetId)) removed.push(edge.id);
  }
  if (removed.length) await tx.entityLink.deleteMany({
    where: { ...where, id: { in: removed } },
  });
  const added = Array.from(desired, ([sourceId, ids]) =>
    Array.from(ids, targetId => ({ userId, sourceId, targetId, origin: "inline" }))).flat();
  if (added.length) await tx.entityLink.createMany({ data: added, skipDuplicates: true });
}

export async function linkAction(userId: string, action: string, payload: { sourceId?: unknown; targetId?: unknown }) {
  const { sourceId, targetId } = payload;
  if (typeof sourceId !== "string" || typeof targetId !== "string" || sourceId === targetId) {
    throw new Error("Choose two different items to link.");
  }
  if (action === "link.remove") {
    await db.entityLink.deleteMany({ where: { userId, sourceId, targetId, origin: "manual" } });
    return { sourceId, targetId };
  }
  if (action !== "link.add") throw new Error("Unknown link action.");
  return db.$transaction(async tx => {
    const count = await tx.entity.count({ where: { userId, id: { in: [sourceId, targetId] } } });
    if (count !== 2) throw new Error("One of these items is no longer available.");
    await tx.entityLink.createMany({ data: [{ userId, sourceId, targetId, origin: "manual" }], skipDuplicates: true });
    return { sourceId, targetId };
  });
}
