import { format, isValid, parseISO } from "date-fns";

export type EntityOption = { id: string; kind: string; title: string; date?: string | null; summary?: string };
export const NEW_DATE = "create-date:";

/** Exact calendar dates stay reachable even on days with many journal entries. */
export function rankEntityOptions(entities: EntityOption[], query: string, matches: EntityOption[], excludeId?: string): EntityOption[] {
  const q = query.toLocaleLowerCase();
  const local: EntityOption[] = entities.filter((item: EntityOption) =>
    !q || item.title.toLocaleLowerCase().includes(q) || item.summary?.toLocaleLowerCase().includes(q) || item.date === q,
  );
  const candidates = [...matches, ...local];
  const unique = new Map<string, EntityOption>();
  for (const item of candidates) if (item.id !== excludeId && !unique.has(item.id)) unique.set(item.id, item);
  const result = [...unique.values()];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q) ? parseISO(q) : null;
  if (date && isValid(date)) {
    const existing = candidates.find(item => item.kind === "date" && item.date === q);
    if (!existing) result.unshift({ id: NEW_DATE + q, title: format(date, "EEEE, MMMM d, yyyy"), date: q, kind: "date" });
    else if (existing.id !== excludeId) {
      const index = result.findIndex(item => item.id === existing.id);
      if (index > 0) result.unshift(...result.splice(index, 1));
    }
  }
  return result.slice(0, 35);
}
