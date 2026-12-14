import type { WorkspaceData } from "./workspace-data";

type Item<List extends keyof WorkspaceData> = WorkspaceData[List] extends (infer T)[] ? T : never;

export type WorkspaceChange = {
  snapshot?: WorkspaceData;
  settings?: WorkspaceData["settings"];
  entities?: WorkspaceData["entities"];
  log?: Item<"logs">;
  slot?: Pick<Item<"slots">, "id" | "done" | "startMinute" | "duration" | "updatedAt">;
  book?: Item<"books">;
  headings?: WorkspaceData["headings"];
  links?: WorkspaceData["links"];
  linkSources?: string[];
};

function put<T extends { id: string }>(rows: T[], row: T) {
  const index = rows.findIndex(item => item.id === row.id);
  if (index === -1) return [...rows, row];
  const next = rows.slice();
  next[index] = row;
  return next;
}

// Merge into the last confirmed state. The provider replays pending optimistic
// edits afterwards so that an earlier response can't undo a later check-in.
export function applyChange(data: WorkspaceData, changes: WorkspaceChange): WorkspaceData {
  if (changes.snapshot) return changes.snapshot;
  const next = { ...data };
  if (changes.settings) next.settings = changes.settings;
  if (changes.log) next.logs = put(data.logs, changes.log);
  if (changes.slot) {
    const slot = changes.slot;
    next.slots = data.slots.map(row => row.id === slot.id ? { ...row, ...slot } : row);
    next.slots.sort((a, b) => a.date.localeCompare(b.date) || (a.startMinute ?? 1440) - (b.startMinute ?? 1440));
  }
  const removed = new Set<string>();
  if (changes.book) {
    const book = changes.book;
    next.books = [book, ...data.books.filter(row => row.id !== book.id)];
    if (changes.headings) {
      const keep = new Set(changes.headings.map(h => h.id));
      for (const row of data.headings)
        if (row.bookId === book.id && !keep.has(row.id)) removed.add(row.id);
      next.headings = [...data.headings.filter(row => row.bookId !== book.id), ...changes.headings];
    }
  }
  if (changes.entities) {
    const updated = new Set(changes.entities.map(e => e.id));
    next.entities = [...changes.entities, ...data.entities.filter(e => !updated.has(e.id) && !removed.has(e.id))];
  }
  if (changes.linkSources && changes.links) {
    const sources = new Set(changes.linkSources);
    next.links = [...data.links.filter(link =>
      !sources.has(link.sourceId) && !removed.has(link.sourceId) && !removed.has(link.targetId)
    ), ...changes.links];
  }
  return next;
}
