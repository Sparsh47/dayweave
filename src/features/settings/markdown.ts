import { readingLabel } from "@/features/books/progress";
import { createHash } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import type { DocNode } from "@/features/books/document";
import type { BackupData } from "./backup";

const escapeLabel = (s: string) => s.replace(/([\\[\]`*_])/g, "\\$1");
const url = (s: string) => s.replace(/[\s<>]/g, (c) => encodeURIComponent(c));
const indented = (s: string) => s.split("\n").join("\n  ");

function render(node: DocNode, entityPaths: Map<string, string>): string {
  const attrs = node.attrs ?? {};
  const pieces = (node.content ?? []).map((child) =>
    render(child, entityPaths),
  );
  const content = pieces.join("");
  switch (node.type) {
    case "doc":
      return pieces.join("\n\n").trim();
    case "text": {
      let s = escapeLabel(node.text || "");
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") s = `**${s}**`;
        if (mark.type === "italic") s = `*${s}*`;
        if (mark.type === "strike") s = `~~${s}~~`;
        if (mark.type === "code") s = "`` " + (node.text || "") + " ``";
        if (mark.type === "link" && mark.attrs?.href)
          s = `[${s}](<${url(String(mark.attrs.href))}>)`;
      }
      return s;
    }
    case "heading":
      return `${"#".repeat(Math.max(1, Math.min(6, Number(attrs.level) || 1)))} ${content}`;
    case "orderedList":
      return pieces
        .map((p, i) => `${(Number(attrs.start) || 1) + i}. ${indented(p)}`)
        .join("\n");
    case "bulletList":
      return pieces.map((p) => `- ${indented(p)}`).join("\n");
    case "listItem":
      return pieces.join("\n");
    case "codeBlock": {
      const raw = (node.content || []).map((n) => n.text || "").join("");
      const ticks = "`".repeat(
        Math.max(3, ...Array.from(raw.matchAll(/`+/g), (m) => m[0].length + 1)),
      );
      return `${ticks}${attrs.language || ""}\n${raw}\n${ticks}`;
    }
    case "blockquote":
      return pieces
        .join("\n\n")
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "summary":
      return `> **Summary** ${content}`;
    case "wikiLink":
    case "wikilink": {
      const path = entityPaths.get(String(attrs.id || attrs.targetId || ""));
      const label = escapeLabel(String(attrs.label || "Linked item"));
      return path ? `[${label}](<../${path}>)` : `[[${label}]]`;
    }
    case "image":
      return `![${escapeLabel(String(attrs.alt || "Image"))}](<${url(String(attrs.src || ""))}>)`;
    case "horizontalRule":
      return "---";
    case "hardBreak":
      return "  \n";
    default:
      return content;
  }
}

function formatTime(minute: number | null) {
  return minute === null
    ? "Flexible"
    : `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function markdownArchive(data: BackupData, serialized: string) {
  const files: Record<string, Uint8Array> = {
    "dayweave.json": strToU8(serialized),
  };
  const paths = new Map<string, string>();
  const entities = new Map(data.entities.map((row) => [row.id, row]));
  const descriptions = new Map<string, string>();
  const links = new Map<string, Set<string>>();
  const backlinks = new Map<string, Set<string>>();
  const byKind: Record<string, string> = {
    activity: "Habits",
    log: "Habit logs",
    book: "Books",
    heading: "Book headings",
    date: "Dates",
    slot: "Timetable",
  };
  for (const row of data.entities) {
    const slug =
      Array.from(row.title.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-"))
        .slice(0, 36)
        .join("")
        .replace(/^-|-$/g, "") || "item";
    paths.set(
      row.id,
      `${byKind[row.kind]}/${slug}-${createHash("sha256").update(row.id).digest("hex").slice(0, 24)}.md`,
    );
  }
  const linkTo = (id: string, depth = "../") =>
    `[${escapeLabel(entities.get(id)?.title || id)}](<${depth}${paths.get(id)}>)`;
  const notes = (value: unknown) => render(value as DocNode, paths);
  const linkGroup = (map: Map<string, Set<string>>, a: string, b: string) => {
    if (!map.has(a)) map.set(a, new Set());
    map.get(a)!.add(b);
  };
  for (const l of data.links) {
    linkGroup(links, l.sourceId, l.targetId);
    linkGroup(backlinks, l.targetId, l.sourceId);
  }
  for (const a of data.activities)
    descriptions.set(
      a.id,
      `${a.category} · Target ${a.target}/month${a.archived ? " · Archived" : ""}`,
    );
  for (const l of data.logs)
    descriptions.set(
      l.id,
      `${l.date} · ${linkTo(l.activityId)} · ${l.done ? "Done" : "Open"}\n\n${notes(l.notes)}`,
    );
  for (const b of data.books)
    descriptions.set(
      b.id,
      `${escapeLabel(b.author)} · ${b.status} · ${readingLabel(b)}\n\n${b.tags.map((t) => "#" + t).join(" ")}\n\n${notes(b.notes)}`,
    );
  for (const h of data.headings)
    descriptions.set(
      h.id,
      `${linkTo(h.bookId)}${h.parentId ? " / " + linkTo(h.parentId) : ""}\n\n${h.summary}`,
    );
  for (const s of data.slots)
    descriptions.set(
      s.id,
      `${s.date} · ${formatTime(s.startMinute)} · ${s.duration} min · ${s.category} · ${s.done ? "Done" : "Unchecked"}\n\n${notes(s.notes)}`,
    );
  const sections = new Map<string, string[]>();
  for (const e of data.entities) {
    const blocks = [
      `# ${escapeLabel(e.title)}`,
      descriptions.get(e.id) ?? e.summary,
    ];
    for (const [label, values] of [
      ["Linked items", links.get(e.id)],
      ["Backlinks", backlinks.get(e.id)],
    ] as const) {
      if (values?.size)
        blocks.push(
          `## ${label}\n\n${[...values].map((id) => `- ${linkTo(id)}`).join("\n")}`,
        );
    }
    files[paths.get(e.id)!] = strToU8(
      blocks.filter(Boolean).join("\n\n") + "\n",
    );
    const heading = byKind[e.kind];
    if (!sections.has(heading)) sections.set(heading, []);
    sections.get(heading)!.push(`- ${linkTo(e.id, "")}`);
  }
  const index = [
    "# Dayweave",
    "Open an item below to read its notes and follow its connections. Import the ZIP or the enclosed dayweave.json in Settings to restore the complete workspace.",
  ];
  for (const [name, items] of sections)
    index.push(`## ${name}\n\n${items.sort().join("\n")}`);
  if (data.rules.length)
    index.push(
      `## Recurring tasks\n\n${data.rules.map((r) => `- **${escapeLabel(r.title)}** · ${r.startDate} · ${formatTime(r.startMinute)} · ${r.duration} min · ${JSON.stringify(r.recurrence)}`).join("\n")}`,
    );
  if (data.templates.length)
    index.push(
      `## Day templates\n\n${data.templates.map((t) => `### ${escapeLabel(t.name)}\n\n\`\`\`json\n${JSON.stringify(t.blocks, null, 2)}\n\`\`\``).join("\n\n")}`,
    );
  files["index.md"] = strToU8(index.join("\n\n") + "\n");
  return zipSync(files);
}
