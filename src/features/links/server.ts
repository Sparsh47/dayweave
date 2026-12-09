import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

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
  const ids = mentionedIds(document).filter(id => id !== sourceId);
  const valid = ids.length ? await tx.entity.findMany({
    where: { userId, id: { in: ids } }, select: { id: true },
  }) : [];
  const targets = valid.map(item => item.id);
  await tx.entityLink.deleteMany({
    where: { sourceId, userId, origin: "inline", ...(targets.length ? { targetId: { notIn: targets } } : {}) },
  });
  if (targets.length) await tx.entityLink.createMany({
    data: targets.map(targetId => ({ userId, sourceId, targetId, origin: "inline" })), skipDuplicates: true,
  });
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
