"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState, type Ref } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays, Check, ChevronLeft, ChevronRight, NotebookPen, PenLine } from "lucide-react";
import { useWorkspace } from "@/components/workspace";
import LinkedItems from "@/components/linked-items";
import { localDateKey, shiftDay } from "@/features/timetable/engine";
import "./journal.css";

type Draft = {
  text: string;
  previous: string;
  timer?: ReturnType<typeof setTimeout>;
  saving?: Promise<void>;
  error?: string;
  conflict?: string;
};

export type JournalHandle = { flush: () => Promise<boolean> };

function useDrafts(date: string, open: boolean) {
  const { mutate, notify } = useWorkspace();
  const drafts = useRef(new Map<string, Draft>());
  const [, redraw] = useReducer(n => n + 1, 0);

  const save = useCallback(async (key: string) => {
    const draft = drafts.current.get(key);
    if (!draft || draft.conflict !== undefined) return;
    clearTimeout(draft.timer);
    if (draft.saving) return draft.saving;
    draft.error = undefined;
    const write = async () => {
      do {
        const text = draft.text;
        const result = await mutate("journal.save", { date: key, text, previous: draft.previous });
        if (result.conflict) {
          draft.conflict = result.saved;
          notify("Review the journal entry for " + key + ". Another device saved changes.");
          return;
        }
        draft.previous = text;
      } while (draft.text !== draft.previous);
      drafts.current.delete(key);
    };
    draft.saving = write().catch((error: Error) => {
      draft.error = error.message || "Couldn’t save this entry.";
    }).finally(() => {
      draft.saving = undefined;
      redraw();
    });
    redraw();
    return draft.saving;
  }, [mutate, notify]);

  function edit(text: string, previous: string) {
    let draft = drafts.current.get(date);
    if (!draft) {
      draft = { text, previous };
      drafts.current.set(date, draft);
    }
    draft.text = text;
    draft.error = undefined;
    clearTimeout(draft.timer);
    if (draft.conflict === undefined) draft.timer = setTimeout(() => void save(date), 550);
    redraw();
  }

  useEffect(() => {
    if (open) return () => { void save(date); };
  }, [date, open, save]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (drafts.current.size) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    function flushHidden() {
      if (document.hidden) for (const day of drafts.current.keys()) void save(day);
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", flushHidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", flushHidden);
    };
  }, [save]);

  return { drafts: drafts.current, edit, save, redraw };
}

// Only long entries need a separate read. Keep previews out of the editable
// field so a failed load can never replace an entry with its first few lines.
function useFullEntry(id: string | undefined, updatedAt: string | undefined) {
  const [loaded, setLoaded] = useState<{ key: string; text?: string; failed?: boolean }>();
  const [retry, setRetry] = useState(0);
  const key = id + ":" + updatedAt;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void fetch("/api/workspace/document?kind=journal&id=" + encodeURIComponent(id), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { summary } = await response.json();
        if (typeof summary !== "string") throw new Error();
        if (!controller.signal.aborted) setLoaded({ key, text: summary });
      }).catch(() => {
        if (!controller.signal.aborted) setLoaded({ key, failed: true });
      });
    return () => controller.abort();
  }, [id, key, retry]);
  return {
    text: loaded?.key === key ? loaded.text : undefined,
    failed: loaded?.key === key && loaded.failed,
    retry: () => { setLoaded(undefined); setRetry(n => n + 1); },
  };
}

export default function Journal({ ref }: { ref: Ref<JournalHandle> }) {
  const { data, date, setDate, view } = useWorkspace();
  const open = view === "journal";
  const { drafts, edit, save, redraw } = useDrafts(date, open);
  const entries = useMemo(() => open ? data.entities.filter(e => e.kind === "date" && e.date && e.summary)
    .sort((a, b) => b.date!.localeCompare(a.date!)) : [], [open, data.entities]);
  const day = open ? data.entities.find(e => e.kind === "date" && e.date === date) : undefined;
  const full = useFullEntry(day?.truncated ? day.id : undefined, day?.updatedAt);
  const draft = drafts.get(date);
  useImperativeHandle(ref, () => ({
    async flush() {
      await Promise.all(Array.from(drafts.keys(), save));
      return drafts.size === 0;
    },
  }), [drafts, save]);
  if (!open) return null;
  const saved = day?.truncated ? full.text : day?.summary ?? "";
  const text = draft?.text ?? saved;
  const words = text?.match(/\S+/gu)?.length ?? 0;
  const selected = parseISO(date);
  const changeDay = (key: string) => {
    if (key) setDate(key);
  };
  const unsaved = Array.from(drafts.keys()).filter(key => key !== date);
  return (
    <section className="daily-journal">
      <header className="journal-header">
        <h1>Daily journal</h1>
        <div className="journal-navigation">
          <button aria-label="Previous day" onClick={() => changeDay(shiftDay(date, -1))}><ChevronLeft size={17} /></button>
          <button onClick={() => changeDay(localDateKey())}>Today</button>
          <label className="journal-picker">
            <CalendarDays size={16} />
            <input type="date" aria-label="Choose journal date" value={date} onChange={e => changeDay(e.target.value)} />
          </label>
          <button aria-label="Next day" onClick={() => changeDay(shiftDay(date, 1))}><ChevronRight size={17} /></button>
        </div>
      </header>
      <div className="journal-columns">
        <div className="journal-main">
          <article className="journal-paper">
            <header>
              <div>
                <span className="eyebrow"><PenLine size={14} /> {format(selected, "EEEE")}</span>
                <h2>{format(selected, "MMMM d, yyyy")}</h2>
              </div>
              <span role="status" className="journal-state">
                {draft?.error || draft?.conflict !== undefined ? "Unsaved" : draft ? "Saving…" :
                  saved ? <><Check size={15} /> Saved</> : null}
              </span>
            </header>
            {text === undefined ? (
              full.failed ? <p role="alert">Couldn’t open this entry. <button className="text-button" onClick={full.retry}>Retry</button></p>
                : <p role="status">Opening entry…</p>
            ) : (
              <textarea key={date} aria-label="Daily journal entry" value={text} maxLength={100000}
                placeholder="What’s on your mind?" onChange={event => edit(event.target.value, saved ?? "")}
                onBlur={() => void save(date)}
                onKeyDown={event => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "s") {
                    event.preventDefault();
                    void save(date);
                  }
                }} />
            )}
            {draft?.conflict !== undefined && (
              <div role="alert" className="journal-conflict">
                <strong>Another device saved a different entry.</strong>
                <p>{draft.conflict || "The saved entry is empty."}</p>
                <button className="text-button" onClick={() => {
                  draft.previous = draft.conflict!;
                  draft.conflict = undefined;
                  void save(date);
                }}>Keep my version</button>
                <button className="text-button" onClick={() => { drafts.delete(date); redraw(); }}>Use saved entry</button>
              </div>
            )}
            <footer>
              <span>{words} {words === 1 ? "word" : "words"}</span>
              {draft?.error && <span role="alert">{draft.error}</span>}
              <button className="text-button" disabled={!draft || !!draft.saving || draft.conflict !== undefined}
                onClick={() => void save(date)}>{draft?.error ? "Retry save" : "Save entry"}</button>
            </footer>
          </article>
          {day && <LinkedItems key={day.id} entityId={day.id} />}
        </div>
        <aside className="journal-recent">
          <h2><NotebookPen size={17} /> Recent entries</h2>
          {unsaved.map(key => <button key={key} onClick={() => changeDay(key)}>
            <strong>{format(parseISO(key), "EEE, MMM d, yyyy")}</strong>
            <span>{drafts.get(key)?.saving ? "Saving…" : "Unsaved draft"}</span>
          </button>)}
          {!entries.length && !unsaved.length && <p>Your first entry will appear here as you write.</p>}
          {entries.filter(entry => !unsaved.includes(entry.date!)).slice(0, 8).map(entry =>
            <button key={entry.id} aria-current={entry.date === date ? "date" : undefined}
              onClick={() => changeDay(entry.date!)}>
              <strong>{format(parseISO(entry.date!), "EEE, MMM d, yyyy")}</strong>
              <span>{entry.summary}</span>
            </button>)}
        </aside>
      </div>
    </section>
  );
}
