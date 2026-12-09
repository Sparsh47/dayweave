"use client";

import { ChevronRight, Link2, Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { useWorkspace } from "@/components/workspace";
import { kindLabel, useEntityOptions, useResolveEntity, type EntityOption } from "./entity-options";
import "./knowledge.css";

type Link = { id: string; sourceId: string; targetId: string; origin: string };

export default function LinkedItems({ entityId }: { entityId: string }) {
  const { data, openEntity, mutate } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const options = useEntityOptions(query, entityId, adding);
  const resolve = useResolveEntity();
  const all = new Map<string, EntityOption>(data.entities.map((item: EntityOption) => [item.id, item]));
  const links: Link[] = data.links;
  const outgoing = links.filter(link => link.sourceId === entityId);
  const incoming = links.filter(link => link.targetId === entityId);
  const targets = [...new Set(outgoing.map(link => link.targetId))];
  const sources = [...new Set(incoming.map(link => link.sourceId))];
  const available = options.filter(item => !outgoing.some(link => link.targetId === item.id && link.origin === "manual")).slice(0, 15);
  async function add(item: EntityOption) {
    if (busy) return;
    setBusy(true);
    try {
      const target = await resolve(item);
      await mutate("link.add", { sourceId: entityId, targetId: target.id }, data => ({
        ...data, links: [...data.links, { id: "pending-" + entityId + target.id, sourceId: entityId, targetId: target.id, origin: "manual",
          userId: data.entities.find(entity => entity.id === entityId)?.userId || "", createdAt: new Date().toISOString(), }],
      }));
      setAdding(false); setQuery("");
    } catch { /* The workspace reports mutation errors. */ }
    finally { setBusy(false); }
  }
  async function remove(targetId: string) {
    try {
      await mutate("link.remove", { sourceId: entityId, targetId }, data => ({
        ...data, links: data.links.filter((edge: Link) => !(edge.sourceId === entityId && edge.targetId === targetId && edge.origin === "manual")),
      }));
    } catch { /* The workspace reports mutation errors. */ }
  }
  return <section className="kw-links" aria-label="Connections">
    <div className="kw-links-title"><span><Link2 size={16} /> Linked items</span>
      <button type="button" className="kw-add" aria-label="Link an item" aria-expanded={adding}
        onClick={() => { setAdding(!adding); setQuery(""); }}>{adding ? <X size={14} /> : <Plus size={14} />} {adding ? "Close" : "Link"}</button>
    </div>
    {adding && <div className="kw-picker">
      <label className="kw-search-field"><Search size={15} /><input autoFocus aria-label="Find an item to link" value={query}
        placeholder="Find an item or YYYY-MM-DD…" onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); setAdding(false); }
          if (event.key === "Enter" && available[0]) { event.preventDefault(); void add(available[0]); }
        }} /></label>
      <div className="kw-picker-results">{available.map(item => <button type="button" key={item.id} disabled={busy} onClick={() => void add(item)}>
        <span>{item.title}</span><small>{kindLabel[item.kind] || item.kind}</small></button>)}
        {!available.length && <p className="kw-empty">No matching items.</p>}</div>
    </div>}
    {!!targets.length && <div className="kw-chips">{targets.map(id => {
      const item = all.get(id);
      if (!item) return null;
      return <span className="kw-chip" key={id}><button type="button" onClick={() => openEntity(id)}>{item.title}</button>
        {outgoing.some(link => link.targetId === id && link.origin === "manual") && <button type="button" aria-label={"Unlink " + item.title} onClick={() => void remove(id)}><X size={12} /></button>}
      </span>;
    })}</div>}
    <details className="kw-backlinks"><summary><ChevronRight size={14} /> Backlinks <span>{sources.length}</span></summary>
      <div className="kw-chips">{sources.map(id => <button type="button" className="kw-chip" key={id} onClick={() => openEntity(id)}>{all.get(id)?.title || "Linked item"}</button>)}</div>
      {!sources.length && <p className="kw-empty">No items link here yet.</p>}
    </details>
  </section>;
}
