"use client";

import { useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/workspace";

import { rankEntityOptions, NEW_DATE, type EntityOption } from "@/features/links/options";
export type { EntityOption } from "@/features/links/options";

export const kindLabel: Record<string, string> = {
  date: "Date", activity: "Habit", log: "Habit log", book: "Book", heading: "Heading", slot: "Time block",
};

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
    return rankEntityOptions(data.entities, trimmed, remote?.query === trimmed ? remote.items : [], excludeId);
  }, [data.entities, enabled, excludeId, remote, trimmed]);
}

export function useResolveEntity() {
  const { mutate } = useWorkspace();
  return async (item: EntityOption) => {
    if (!item.id.startsWith(NEW_DATE)) return item;
    return await mutate("habit.ensureDate", { date: item.date }) as EntityOption;
  };
}
