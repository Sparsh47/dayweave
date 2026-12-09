"use client";

import { useEffect, useMemo, useState } from "react";
import { isValid, parseISO, format } from "date-fns";
import { useWorkspace } from "@/components/workspace";

export type EntityOption = { id: string; kind: string; title: string; date?: string | null; summary?: string };
export const kindLabel: Record<string, string> = {
  date: "Date", activity: "Habit", log: "Habit log", book: "Book", heading: "Heading", slot: "Time block",
};
const NEW_DATE = "create-date:";

export function useEntityOptions(query: string, excludeId?: string, enabled = true) {
  const { data } = useWorkspace();
  const [remote, setRemote] = useState<{ query: string; items: EntityOption[] } | null>(null);
  const trimmed = query.trim();
  useEffect(() => {
    if (!enabled || !trimmed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/search?q=" + encodeURIComponent(trimmed), { signal: controller.signal });
        if (response.ok) {
          const result = await response.json();
          if (!controller.signal.aborted && Array.isArray(result.items)) setRemote({ query: trimmed, items: result.items });
        }
      } catch { /* Snapshot results remain usable when a request is interrupted. */ }
    }, 120);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [trimmed, enabled]);
  return useMemo(() => {
    if (!enabled) return [];
    const q = trimmed.toLocaleLowerCase();
    const local: EntityOption[] = data.entities.filter((item: EntityOption) =>
      !q || item.title.toLocaleLowerCase().includes(q) || item.summary?.toLocaleLowerCase().includes(q) || item.date === q,
    );
    const candidates = remote?.query === trimmed ? [...remote.items, ...local] : local;
    const unique = new Map<string, EntityOption>();
    for (const item of candidates) if (item.id !== excludeId && !unique.has(item.id)) unique.set(item.id, item);
    const result = [...unique.values()];
    const date = /^\d{4}-\d{2}-\d{2}$/.test(q) ? parseISO(q) : null;
    if (date && isValid(date) && !result.some(item => item.kind === "date" && item.date === q)) {
      result.unshift({ id: NEW_DATE + q, title: format(date, "EEEE, MMMM d, yyyy"), date: q, kind: "date" });
    }
    return result.slice(0, 35);
  }, [data.entities, enabled, excludeId, remote, trimmed]);
}

export function useResolveEntity() {
  const { mutate } = useWorkspace();
  return async (item: EntityOption) => {
    if (!item.id.startsWith(NEW_DATE)) return item;
    return await mutate("habit.ensureDate", { date: item.date }) as EntityOption;
  };
}
