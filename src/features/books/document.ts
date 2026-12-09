/** The book document owns heading identity. The derived graph can be rebuilt after a restore. */
export type DocNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

export type OutlineItem = {
  id: string;
  title: string;
  summary: string;
  level: number;
  position: number;
  parentId: string | null;
  blocks: DocNode[];
};

export type Layout = {
  direction?: "TB" | "LR";
  positions?: Record<string, { x: number; y: number }>;
  collapsed?: string[];
};

export const emptyDoc: DocNode = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

export function plainText(node: DocNode): string {
  if (node.type === "text") return node.text || "";
  if (node.type === "wikiLink" || node.type === "wikilink")
    return String(node.attrs?.label || "");
  if (node.type === "hardBreak") return " ";
  return (node.content || [])
    .map(plainText)
    .join(["paragraph", "heading"].includes(node.type) ? "" : " ")
    .trim();
}

export function normalizeHeadings(doc: DocNode, newId: () => string): DocNode {
  const ids = new Set<string>();
  return {
    ...doc,
    content: (doc.content || []).map((block) => {
      if (block.type !== "heading") return block;
      let id = block.attrs?.id;
      if (typeof id !== "string" || !/^[\w:-]{1,160}$/.test(id) || ids.has(id))
        id = newId();
      ids.add(id as string);
      return { ...block, attrs: { ...block.attrs, id } };
    }),
  };
}

export function outline(doc: DocNode): OutlineItem[] {
  const items: OutlineItem[] = [];
  const stack: OutlineItem[] = [];
  for (const block of doc.content || []) {
    if (block.type === "heading") {
      const id = block.attrs?.id;
      if (typeof id !== "string") continue;
      const level = Math.max(1, Math.min(3, Number(block.attrs?.level) || 1));
      while (stack.length && stack[stack.length - 1].level >= level)
        stack.pop();
      const item = {
        id,
        title: plainText(block) || "Untitled heading",
        summary: "",
        level,
        position: items.length,
        parentId: stack[stack.length - 1]?.id || null,
        blocks: [block],
      };
      items.push(item);
      stack.push(item);
    } else {
      stack[stack.length - 1]?.blocks.push(block);
    }
  }
  for (const item of items) {
    const blocks = item.blocks.slice(1);
    const explicit = blocks.find(
      (block) => block.type === "summary" && plainText(block),
    );
    const first = blocks.find(
      (block) =>
        ["paragraph", "bulletList", "orderedList", "blockquote"].includes(
          block.type,
        ) && plainText(block),
    );
    const source = explicit || first;
    if (!source) continue;
    const text = plainText(
      source.type.endsWith("List") ? source.content?.[0] || source : source,
    );
    item.summary =
      !explicit && text.length > 220
        ? text.slice(0, 217).replace(/\s+\S*$/, "") + "…"
        : text;
  }
  return items;
}
