"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, CalendarDays, CalendarRange, CheckSquare, FileText, Heading, Search, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useWorkspace } from "@/components/workspace";
import { kindLabel, useEntityOptions, useResolveEntity, type EntityOption } from "./entity-options";
import "./knowledge.css";

export function EntityIcon({ kind, size = 17 }: { kind: string; size?: number }) {
  const Icon = ({ date: CalendarDays, activity: CheckSquare, log: FileText, book: BookOpen, heading: Heading, slot: CalendarRange })[kind] || FileText;
  return <Icon size={size} aria-hidden="true" />;
}

export default function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { openEntity } = useWorkspace();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const options = useEntityOptions(query, undefined, open);
  const resolve = useResolveEntity();
  const id = useId();
  useEffect(() => { if (open) { setQuery(""); setActive(0); } }, [open]);
  const index = Math.min(active, Math.max(0, options.length - 1));
  useEffect(() => {
    if (open) document.getElementById(id + index)?.scrollIntoView({ block: "nearest" });
  }, [id, index, open]);
  async function choose(item: EntityOption) {
    try {
      const target = await resolve(item);
      onOpenChange(false);
      requestAnimationFrame(() => openEntity(target.id));
    } catch { /* The workspace reports mutation errors. */ }
  }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="kw-overlay" />
      <Dialog.Content className="kw-command" aria-describedby={undefined}>
        <Dialog.Title className="kw-visually-hidden">Search your workspace</Dialog.Title>
        <div className="kw-search-field"><Search size={20} aria-hidden="true" />
          <input autoFocus placeholder="Search your workspace…" aria-label="Search your workspace"
            role="combobox" aria-expanded aria-controls={id} aria-autocomplete="list"
            aria-activedescendant={options.length ? id + index : undefined}
            value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}
            onKeyDown={event => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setActive(options.length ? (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : 0);
              } else if (event.key === "Enter" && options[index]) {
                event.preventDefault(); void choose(options[index]);
              }
            }} />
          <Dialog.Close className="kw-icon-button" aria-label="Close search"><X size={18} /></Dialog.Close>
        </div>
        <div role="listbox" aria-label="Matching items" className="kw-results" id={id}>
          {options.map((item, i) => <button type="button" role="option" id={id + i} aria-selected={i === index}
            className="kw-result" key={item.id} onMouseMove={() => setActive(i)} onClick={() => void choose(item)}>
            <span className="kw-kind-icon"><EntityIcon kind={item.kind} /></span>
            <span className="kw-result-text"><strong>{item.title}</strong>{item.summary && <small>{item.summary}</small>}</span>
            <span className="kw-kind-label">{kindLabel[item.kind] || item.kind}</span>
          </button>)}
          {!options.length && <p className="kw-empty">No matching items.</p>}
        </div>
        <div className="kw-shortcuts"><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span><span><kbd>Esc</kbd> Close</span></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
