import type { Prisma } from "@prisma/client";
import { readPreferences } from "@/lib/preferences";
import { recurrenceLabels, validDateKey } from "@/features/timetable/engine";

import { trackedReading, validateCounts } from "@/features/books/progress";

export class InvalidBackup extends Error {}
const invalid = (message: string): never => {
  throw new InvalidBackup(message);
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid("Expected an object in the backup.");
  return value as Record<string, unknown>;
}
const string = (v: unknown) =>
  typeof v === "string" ? v : invalid("Expected a string field.");
const id = (v: unknown) =>
  typeof v === "string" && v.length > 0 && v.length <= 512
    ? v
    : invalid("Invalid record ID.");
const number = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v)
    ? v
    : invalid("Invalid numeric field.");
const bool = (v: unknown) =>
  typeof v === "boolean" ? v : invalid("Invalid boolean field.");
const nullable =
  <T>(parse: (v: unknown) => T) =>
  (v: unknown) =>
    v === null ? null : parse(v);
const instant = (v: unknown) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v))
    ? new Date(v).toISOString()
    : invalid("Invalid timestamp.");
const date = (v: unknown) => {
  return validDateKey(v) ? v : invalid("Invalid calendar date.");
};
const json = (v: unknown) => object(v) as Prisma.InputJsonObject;
const list = (v: unknown) =>
  Array.isArray(v) ? (v as Prisma.InputJsonArray) : invalid("Expected a list.");
const stringList = (v: unknown) =>
  Array.isArray(v) && v.every((s) => typeof s === "string")
    ? (v as string[])
    : invalid("Expected a list of tags.");
const doc = (v: unknown) => {
  const document = json(v);
  if (document.type !== "doc" || !Array.isArray(document.content))
    return invalid("Invalid rich-text document.");
  const pending: { node: unknown; depth: number }[] = [
    { node: document, depth: 0 },
  ];
  while (pending.length) {
    const { node, depth } = pending.pop()!;
    const n = object(node);
    if (
      depth > 100 ||
      typeof n.type !== "string" ||
      (n.type === "text" && typeof n.text !== "string")
    )
      return invalid("Invalid rich-text node.");
    if (n.attrs !== undefined) object(n.attrs);
    if (
      n.marks !== undefined &&
      (!Array.isArray(n.marks) ||
        n.marks.some((m) => typeof object(m).type !== "string"))
    )
      return invalid("Invalid text formatting.");
    if (n.content !== undefined) {
      if (!Array.isArray(n.content))
        return invalid("Invalid rich-text content.");
      for (const child of n.content)
        pending.push({ node: child, depth: depth + 1 });
    }
  }
  return document;
};

function graphLayout(value: unknown) {
  const layout = json(value);
  if (
    layout.direction !== undefined &&
    layout.direction !== "TB" &&
    layout.direction !== "LR"
  )
    return invalid("Invalid graph direction.");
  if (layout.collapsed !== undefined) stringList(layout.collapsed);
  if (layout.positions !== undefined) {
    for (const entry of Object.values(object(layout.positions))) {
      const point = object(entry);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
        return invalid("Invalid graph position.");
    }
  }
  return layout;
}

function recurrence(value: unknown) {
  const rule = json(value);
  if (
    typeof rule.type !== "string" ||
    !Object.hasOwn(recurrenceLabels, rule.type)
  )
    return invalid("Invalid recurrence type.");
  if (rule.type === "specific" || rule.type === "twice") {
    if (
      !Array.isArray(rule.weekdays) ||
      !rule.weekdays.length ||
      rule.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
    )
      return invalid("Invalid recurrence weekdays.");
    if (rule.type === "twice" && new Set(rule.weekdays).size !== 2)
      return invalid("Twice-weekly rules require two weekdays.");
  }
  if (
    rule.type === "interval" &&
    (typeof rule.interval !== "number" ||
      !Number.isInteger(rule.interval) ||
      rule.interval < 1)
  )
    return invalid("Invalid recurrence interval.");
  if (
    rule.exceptions !== undefined &&
    (!Array.isArray(rule.exceptions) || !rule.exceptions.every(validDateKey))
  )
    return invalid("Invalid recurrence exceptions.");
  return rule;
}

const timestamps = { createdAt: instant, updatedAt: instant };
const tables = {
  entities: {
    id,
    kind: string,
    title: string,
    summary: string,
    date: nullable(date),
    ...timestamps,
  },
  activities: {
    id,
    name: string,
    icon: string,
    color: string,
    category: string,
    target: number,
    position: number,
    archived: bool,
    ...timestamps,
  },
  logs: { id, activityId: id, date, done: bool, notes: doc, ...timestamps },
  books: {
    id,
    title: string,
    author: string,
    cover: nullable(string),
    status: string,
    progress: number,
    readingUnit: (v: unknown) => v === undefined ? "chapters" : string(v),
    readingTotal: (v: unknown) => v === undefined || v === null ? null : number(v),
    readingCompleted: (v: unknown) => v === undefined ? 0 : number(v),
    tags: stringList,
    notes: doc,
    layout: graphLayout,
    ...timestamps,
  },
  headings: {
    id,
    bookId: id,
    title: string,
    summary: string,
    level: number,
    position: number,
    parentId: nullable(id),
  },
  rules: {
    id,
    title: string,
    category: string,
    startDate: date,
    startMinute: nullable(number),
    duration: number,
    recurrence,
    activityId: nullable(id),
    bookId: nullable(id),
    archived: bool,
    ...timestamps,
  },
  slots: {
    id,
    ruleId: nullable(id),
    date,
    title: string,
    category: string,
    startMinute: nullable(number),
    duration: number,
    done: bool,
    notes: doc,
    activityId: nullable(id),
    bookId: nullable(id),
    ...timestamps,
  },
  templates: { id, name: string, blocks: list, ...timestamps },
  links: { id, sourceId: id, targetId: id, origin: string, createdAt: instant },
};

type Schema = Record<string, (value: unknown) => unknown>;
type Row<S extends Schema> = { [K in keyof S]: ReturnType<S[K]> };
function readRows<S extends Schema>(
  table: string,
  schema: S,
  value: unknown,
): Row<S>[] {
  if (!Array.isArray(value)) return invalid(`The backup is missing ${table}.`);
  const ids = new Set<string>();
  return value.map((raw) => {
    const fields = object(raw);
    const key = id(fields.id);
    if (ids.has(key)) return invalid(`Duplicate ID in ${table}.`);
    ids.add(key);
    // Copy only defined columns. Ownership always comes from the session.
    return Object.fromEntries(
      Object.entries(schema).map(([name, parse]) => [
        name,
        parse(fields[name]),
      ]),
    ) as Row<S>;
  });
}

export function readBackup(value: unknown) {
  const backup = object(value);
  if (backup.format !== "dayweave" || backup.version !== 1)
    return invalid("Choose a version 1 Dayweave backup.");
  const snapshot = object(backup.workspace);
  const rows = <K extends keyof typeof tables>(key: K) =>
    readRows(key, tables[key], snapshot[key]);
  const data = {
    settings: json(snapshot.settings),
    entities: rows("entities"),
    activities: rows("activities"),
    logs: rows("logs"),
    books: rows("books"),
    headings: rows("headings"),
    rules: rows("rules"),
    slots: rows("slots"),
    templates: rows("templates"),
    links: rows("links"),
  };
  try {
    readPreferences(data.settings);
  } catch {
    return invalid("Invalid workspace schedule preferences.");
  }
  for (const book of data.books) {
    try {
      validateCounts(book);
    } catch (error) {
      return invalid(error instanceof Error ? error.message : "Invalid reading counts.");
    }
    if (book.readingTotal !== null)
      Object.assign(book, trackedReading(book.readingCompleted, book.readingTotal, book.status));
  }
  const entities = new Map(data.entities.map((row) => [row.id, row]));
  const concreteIds = new Set<string>();
  for (const [kind, records] of [
    ["activity", data.activities],
    ["log", data.logs],
    ["book", data.books],
    ["heading", data.headings],
    ["slot", data.slots],
  ] as const) {
    for (const row of records) {
      if (entities.get(row.id)?.kind !== kind)
        return invalid(`Missing matching ${kind} entity.`);
      concreteIds.add(row.id);
    }
  }
  if (
    data.entities.some((e) =>
      e.kind === "date" ? !e.date : !concreteIds.has(e.id),
    )
  )
    return invalid("A registry record has no corresponding item.");
  const ruleIds = new Set(data.rules.map((r) => r.id));
  function checkRef(key: string | null, kind: string) {
    if (key !== null && entities.get(key)?.kind !== kind)
      invalid(`Unknown ${kind} reference.`);
  }
  for (const log of data.logs) checkRef(log.activityId, "activity");
  const headings = new Map(data.headings.map((h) => [h.id, h]));
  for (const heading of data.headings) {
    if (heading.level < 1 || heading.level > 3)
      return invalid("Invalid book heading level.");
    checkRef(heading.bookId, "book");
    if (heading.parentId !== null) {
      const parent = headings.get(heading.parentId);
      if (
        !parent ||
        parent.bookId !== heading.bookId ||
        parent.level >= heading.level
      )
        return invalid("Invalid book heading hierarchy.");
    }
  }
  for (const block of [...data.rules, ...data.slots]) {
    checkRef(block.activityId, "activity");
    checkRef(block.bookId, "book");
  }
  if (data.slots.some((s) => s.ruleId !== null && !ruleIds.has(s.ruleId)))
    return invalid("Unknown recurrence rule.");
  if (
    data.links.some(
      (l) => !entities.has(l.sourceId) || !entities.has(l.targetId),
    )
  )
    return invalid("A link points outside this backup.");
  return data;
}
export type BackupData = ReturnType<typeof readBackup>;
