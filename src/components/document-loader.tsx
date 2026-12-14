"use client";

import { useEffect, useState, type ReactNode } from "react";
import { prepareEditor } from "./note-editor";
import type { DocNode } from "@/features/books/document";

// Key this component by record ID. Once editing begins, keep the editor mounted
// even if a later workspace snapshot defers this document due to its new size.
export default function DocumentLoader({ kind, id, notes, children, fallback }: {
  kind: "book" | "log" | "slot";
  id: string;
  notes: unknown;
  fallback?: (message: ReactNode) => ReactNode;
  children: (doc: DocNode) => ReactNode;
}) {
  const [doc, setDoc] = useState<DocNode | null>(() => notes as DocNode | null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (doc || failed) return;
    prepareEditor();
    const controller = new AbortController();
    const params = new URLSearchParams({ kind, id });
    void fetch("/api/workspace/document?" + params, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const record = await response.json();
        if (!record.notes) throw new Error();
        if (!controller.signal.aborted) setDoc(record.notes);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [doc, failed, id, kind]);
  if (doc) return children(doc);
  const status = failed ? <p role="alert">Couldn’t load notes. <button className="text-button" onClick={() => setFailed(false)}>Retry</button></p>
    : <p role="status" className="editor-loading">Opening notes…</p>;
  return fallback ? fallback(status) : status;
}
