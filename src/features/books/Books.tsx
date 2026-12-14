"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenText,
  Check,
  ChevronRight,
  Columns2,
  FileText,
  GitFork,
  LibraryBig,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { useWorkspace } from "@/components/workspace";
import DocumentLoader from "@/components/document-loader";
import RichEditor, { prepareEditor } from "@/components/note-editor";
import LinkedItems from "@/components/linked-items";
import type { WorkspaceData } from "@/lib/workspace-data";
import { emptyDoc, outline, type DocNode, type Layout } from "./document";
import { maxReadingTotal, readingLabel, sameCounts, trackedReading, type ReadingCounts, type ReadingUnit } from "./progress";
import "./books.css";

const Flowchart = dynamic(() => import("./Flowchart"), {
  ssr: false,
  loading: () => <div className="bk-panel bk-loading">Loading flowchart…</div>,
});

type Status = "Reading" | "Completed" | "Queued";
interface Book extends ReadingCounts {
  id: string;
  title: string;
  author: string;
  status: Status;
  progress: number;
  tags: string[];
  cover?: string | null;
  notes: DocNode;
  layout: Layout;
}
function fromRow(row: WorkspaceData["books"][number]): Book {
  return {
    ...row,
    status: row.status as Status,
    notes: (row.notes || emptyDoc) as DocNode,
    layout: (row.layout || {}) as Layout,
  };
}
type SaveState = "saved" | "saving" | "error";
const modes = ["Notes", "Flowchart", "Split view"] as const;
type Mode = (typeof modes)[number];
const icons = [FileText, GitFork, Columns2];
const statuses: Status[] = ["Reading", "Completed", "Queued"];
const palette = [
  ["#244a41", "#e6edce"],
  ["#693f32", "#f2dcc4"],
  ["#3c4767", "#eae0bc"],
  ["#5d5933", "#f0e7c5"],
  ["#5f394d", "#f6e9d9"],
  ["#365466", "#def3ed"],
];
function Cover({
  book,
  small = false,
}: {
  book: Pick<Book, "title" | "author" | "cover">;
  small?: boolean;
}) {
  const hash = [...book.title].reduce(
    (n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0,
    17,
  );
  const color = palette[hash % palette.length];
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div
      aria-hidden="true"
      className={"bk-cover " + (small ? " small" : "")}
      style={
        { "--book-cloth": color[0], "--book-gilt": color[1] } as CSSProperties
      }
    >
      {book.cover && book.cover !== failed ? (
        <img
          src={book.cover}
          loading={small ? "eager" : "lazy"}
          alt=""
          onError={() => setFailed(book.cover || null)}
        />
      ) : (
        <>
          <div className="bk-binding" />
          <div className="bk-cover-frame">
            <span>{book.author}</span>
            <strong>{book.title}</strong>
            <svg
              viewBox="0 0 120 75"
              fill="none"
              stroke="currentColor"
              strokeWidth=".8"
              preserveAspectRatio="xMidYMax meet"
            >
              {[0, 1, 2, 3, 4, 5, 6].map((i) =>
                hash % 2 === 0 ? (
                  <path
                    key={i}
                    d={
                      "M-8 " +
                      (66 - i * 5) +
                      "Q32 " +
                      (28 - i * 6) +
                      " 60 " +
                      (49 - i * 5) +
                      " T130 " +
                      (27 - i * 4)
                    }
                  />
                ) : (
                  <ellipse
                    key={i}
                    cx="60"
                    cy="69"
                    rx={14 + i * 7}
                    ry={22 + i * 7}
                  />
                ),
              )}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

function originalCounts({ readingUnit, readingTotal, readingCompleted }: ReadingCounts): ReadingCounts {
  return { readingUnit, readingTotal, readingCompleted };
}

function BookForm({ book, onClose }: { book?: Book; onClose: () => void }) {
  const { mutate, navigate, refresh } = useWorkspace();
  const [title, setTitle] = useState(book?.title || ""),
    [author, setAuthor] = useState(book?.author || "");
  const [status, setStatus] = useState<Status>(book?.status || "Reading");
  // Compare edits with the counts shown when this dialog opened, even after a refresh.
  const [initialCounts] = useState(() => book && originalCounts(book));
  const hasPriorReading = !!book && (book.readingCompleted > 0 || (book.readingTotal === null && book.progress > 0));
  const [unit, setUnit] = useState<ReadingUnit>(book?.readingUnit === "pages" ? "pages" : "chapters");
  const [totalText, setTotalText] = useState(book?.readingTotal?.toString() ?? "");
  const [readText, setReadText] = useState(
    book && book.readingTotal === null && book.progress > 0 ? "" : String(book?.readingCompleted ?? 0),
  );
  const total = totalText === "" ? null : Number(totalText);
  const read = Number(readText);
  const calculated = total && readText !== "" && read <= total ? trackedReading(read, total, status) : null;
  const counts = { readingUnit: unit, readingTotal: total, readingCompleted: total === null ? 0 : read };
  const [tags, setTags] = useState((book?.tags || []).join(", ")),
    [cover, setCover] = useState(book?.cover || "");
  const [pending, setPending] = useState(false),
    [confirm, setConfirm] = useState(false),
    [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await mutate(book ? "book.update" : "book.create", {
        id: book?.id,
        title,
        author,
        status,
        ...(!initialCounts || !sameCounts(initialCounts, counts) ? {
          reading: counts,
          previousReading: initialCounts,
        } : {}),
        tags: tags
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        ...(cover !== book?.cover ? { cover: cover || null } : {}),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this book.");
      void refresh().catch(() => {});
    } finally {
      setPending(false);
    }
  }
  async function remove() {
    if (!book || pending) return;
    setPending(true);
    try {
      await mutate("book.delete", { id: book.id });
      navigate("books");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove this book.");
      setPending(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="bk-overlay" />
        <Dialog.Content className="bk-dialog" aria-describedby={undefined}>
          <div className="bk-dialog-head">
            <Dialog.Title>{book ? "Edit book" : "Add a book"}</Dialog.Title>
            <Dialog.Close aria-label="Close" disabled={pending}>
              <X size={18} />
            </Dialog.Close>
          </div>
          <form onSubmit={save}>
            <label>
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={300}
                required
                autoFocus
              />
            </label>
            <label>
              Author
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={300}
              />
            </label>
            <div className="bk-form-row">
              <label>
                Track reading by
                <select value={unit} onChange={(e) => {
                  setUnit(e.target.value as ReadingUnit);
                  setTotalText("");
                  setReadText(hasPriorReading ? "" : "0");
                }}>
                  <option value="chapters">Chapters</option>
                  <option value="pages">Pages</option>
                </select>
              </label>
              <label>
                Total {unit}
                <input type="number" min="1" max={maxReadingTotal} step="1"
                  required={!book || book.readingTotal !== null} value={totalText}
                  onChange={(e) => setTotalText(e.target.value)} />
              </label>
            </div>
            <div className="bk-form-row">
              <label>
                {unit === "chapters" ? "Chapters read" : "Pages read"}
                <input type="number" min="0" max={total ?? undefined} step="1"
                  disabled={total === null} required={total !== null} value={readText}
                  onChange={(e) => setReadText(e.target.value)} />
              </label>
              <label>
                Reading status
                <select value={calculated?.status ?? status}
                  disabled={total !== null && read > 0}
                  onChange={(e) => setStatus(e.target.value as Status)}>
                  {(total === null ? statuses : statuses.filter((s) => s !== "Completed" || calculated?.status === s)).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            {calculated ? <p className="bk-progress-hint" aria-live="polite">{calculated.progress}% read</p>
              : book && book.readingTotal === null && book.progress > 0 && (
                <p className="bk-progress-hint">Previously saved at {book.progress}%. Enter the total and how many you’ve read to start tracking.</p>
              )}
            <label>
              Tags
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Separate tags with commas"
              />
            </label>
            <label>
              Cover image URL
              <input
                type="url"
                value={cover.startsWith("http") ? cover : ""}
                placeholder="https://…"
                onChange={(e) => setCover(e.target.value)}
              />
            </label>
            <label className="bk-file-label">
              Or upload a cover
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) {
                    setError("Choose an image under 2 MB.");
                    return;
                  }
                  try {
                    const url = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result));
                      reader.onerror = reject;
                      reader.readAsDataURL(file);
                    });
                    setCover(url);
                    setError("");
                  } catch {
                    setError("Could not read that cover image.");
                  }
                }}
              />
            </label>
            {cover && (
              <div className="bk-cover-preview">
                <img src={cover} alt="Cover preview" />
                <button type="button" onClick={() => setCover("")}>
                  Remove cover
                </button>
              </div>
            )}
            {error && (
              <p className="bk-error" role="alert">
                {error}
              </p>
            )}
            <div className="bk-dialog-foot">
              {book && (
                <button
                  className="bk-icon danger"
                  type="button"
                  title="Delete book"
                  onClick={() => setConfirm((x) => !x)}
                >
                  <Trash2 size={16} />
                </button>
              )}
              <Dialog.Close
                disabled={pending}
                type="button"
                className="bk-button secondary"
              >
                Cancel
              </Dialog.Close>
              <button disabled={pending} type="submit" className="bk-button">
                {pending ? "Saving…" : book ? "Save changes" : "Add book"}
              </button>
            </div>
            {confirm && (
              <div className="bk-delete-confirm">
                <p>
                  Delete this book, its notes, flowchart and associated links?
                </p>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void remove()}
                >
                  Delete book
                </button>
              </div>
            )}
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BookLibrary({
  creating,
  onClose,
}: {
  creating: boolean;
  onClose: () => void;
}) {
  const { data, navigate } = useWorkspace();
  const [filter, setFilter] = useState<Status | "All">("All"),
    [query, setQuery] = useState("");
  const books = data.books.map(fromRow);
  const filtered = books.filter(
    (b) =>
      (filter === "All" || b.status === filter) &&
      [b.title, b.author, ...b.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="bk-page">
      <header className="bk-page-head">
        <div>
          <div className="bk-eyebrow">
            <LibraryBig size={14} /> Knowledge
          </div>
          <h1>Book library</h1>
          <p>Your reading shelf and connected notes.</p>
        </div>
        <button className="bk-button" onClick={() => navigate("books", "new")}>
          <Plus size={16} /> Add book
        </button>
      </header>
      <div className="bk-filter-row">
        <div className="bk-filter" aria-label="Filter books by status">
          {(["All", ...statuses] as const).map((s) => (
            <button
              key={s}
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
            >
              {s}
              {s === "All" ? <span>{books.length}</span> : null}
            </button>
          ))}
        </div>
        <label className="bk-search">
          <Search size={16} />
          <input
            aria-label="Search books"
            placeholder="Find a book…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {filtered.length ? (
        <div className="bk-shelf">
          {filtered.map((book) => (
            <button
              className="bk-shelf-card"
              onPointerEnter={prepareEditor}
              onFocus={prepareEditor}
              key={book.id}
              onClick={() => navigate("books", book.id)}
            >
              <div className="bk-cover-stage">
                <Cover book={book} />
              </div>
              <div className="bk-card-copy">
                <span className={"bk-badge " + book.status.toLowerCase()}>
                  {book.status}
                </span>
                <h2>{book.title}</h2>
                {book.author && <p>{book.author}</p>}
                <div className="bk-card-progress" aria-label={readingLabel(book)} title={readingLabel(book)}>
                  <span>
                    <i style={{ width: book.progress + "%" }} />
                  </span>
                  <small>{book.progress}%</small>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="bk-empty">
          <BookOpenText size={35} />
          <h2>{books.length ? "No books match" : "Start your bookshelf"}</h2>
          <p>
            {books.length
              ? "Try another title, author, tag or status."
              : "Add a book to collect notes and map its ideas."}
          </p>
          <button
            className="bk-button secondary"
            onClick={() => {
              if (books.length) {
                setQuery("");
                setFilter("All");
              } else navigate("books", "new");
            }}
          >
            {books.length ? "Clear filters" : "Add your first book"}
            <ArrowRight size={15} />
          </button>
        </div>
      )}
      {creating && <BookForm onClose={onClose} />}
    </div>
  );
}

function useBookDraft(book: Book) {
  const { mutate } = useWorkspace();
  const [doc, setDoc] = useState<DocNode>(book.notes || emptyDoc),
    [status, setStatus] = useState<SaveState>("saved"),
    [error, setError] = useState("");
  const request = useRef(mutate);
  request.current = mutate;
  const latest = useRef(doc),
    revision = useRef(0),
    persisted = useRef(0),
    running = useRef<Promise<void> | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = useRef(true);
  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (persisted.current === revision.current) return;
    running.current = (async () => {
      while (persisted.current < revision.current) {
        const savingRevision = revision.current;
        if (active.current) setStatus("saving");
        await request.current("book.notes", {
          id: book.id,
          notes: latest.current,
        });
        persisted.current = savingRevision;
      }
      if (active.current) {
        setStatus("saved");
        setError("");
      }
    })()
      .catch((err) => {
        if (active.current) {
          setStatus("error");
          setError(
            err instanceof Error ? err.message : "Could not save notes.",
          );
        }
        throw err;
      })
      .finally(() => {
        running.current = null;
      });
    return running.current;
  }, [book.id]);
  useEffect(() => {
    active.current = true;
    function warn(event: BeforeUnloadEvent) {
      if (persisted.current !== revision.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      active.current = false;
      clearTimeout(timer.current);
      void flush().catch(() => {});
      window.removeEventListener("beforeunload", warn);
    };
  }, [flush]);
  const change = useCallback(
    (value: DocNode) => {
      latest.current = value;
      revision.current++;
      setDoc(value);
      setStatus("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush().catch(() => {}), 650);
    },
    [flush],
  );
  return { doc, change, status, error, flush };
}

function ReadingCheckIn({ book }: { book: Book }) {
  const { mutate, refresh } = useWorkspace();
  const [page, setPage] = useState("");
  const [saving, setSaving] = useState(false);
  const chapters = book.readingUnit === "chapters";
  async function record(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const previousReading = originalCounts(book);
    try {
      await mutate("book.update", {
        id: book.id, previousReading,
        reading: { ...previousReading, readingCompleted: chapters ? book.readingCompleted + 1 : Number(page) },
      });
    } catch {
      // The workspace shows the error. Refresh the counter if another device updated it.
      await refresh().catch(() => {});
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="bk-check-in" onSubmit={record}>
      {!chapters && <label>Read through page
        <input type="number" step="1" min={book.readingCompleted + 1} max={book.readingTotal ?? undefined}
          required value={page} onChange={(e) => setPage(e.target.value)} />
      </label>}
      <button className="bk-button secondary" disabled={saving} type="submit">
        {chapters && <Check size={14} />}
        {saving ? "Saving…" : chapters ? "Finish chapter " + (book.readingCompleted + 1) : "Save page"}
      </button>
    </form>
  );
}

function ReadingDesk({
  book,
  headingId,
}: {
  book: Book;
  headingId: string | null;
}) {
  const { navigate, mutate, data } = useWorkspace();
  const { doc, change, status, error, flush } = useBookDraft(book);
  const [mode, setMode] = useState<Mode>(headingId ? "Split view" : "Notes");
  const [selected, setSelected] = useState<string | null>(headingId),
    [editing, setEditing] = useState(false);
  const [layout, setLayout] = useState<Layout>(book.layout || {}),
    [layoutError, setLayoutError] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const layoutChain = useRef(Promise.resolve()),
    mutateRef = useRef(mutate);
  mutateRef.current = mutate;
  const items = useMemo(() => outline(doc), [doc]),
    current = items.find((h) => h.id === selected);
  const changeLayout = useCallback(
    (value: Layout) => {
      setLayout(value);
      layoutChain.current = layoutChain.current
        .catch(() => {})
        .then(async () => {
          await flush();
          await mutateRef.current("book.layout", {
            id: book.id,
            layout: value,
          });
          setLayoutError("");
        })
        .catch((e) =>
          setLayoutError(
            e instanceof Error ? e.message : "Could not save graph layout.",
          ),
        );
    },
    [book.id, flush],
  );
  useEffect(() => {
    setSelected(headingId);
    if (headingId) setMode("Split view");
  }, [headingId]);
  useEffect(() => {
    if (!selected || !editor || editor.isDestroyed) return;
    const key = new PluginKey("book-heading-focus");
    editor.registerPlugin(
      new Plugin({
        key,
        props: {
          decorations(state) {
            const marks: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.type.name === "heading" && node.attrs.id === selected) {
                marks.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    class: "bk-heading-highlight",
                  }),
                );
              }
            });
            return DecorationSet.create(state.doc, marks);
          },
        },
      }),
    );
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(key);
    };
  }, [editor, selected]);
  const reveal = useCallback(
    (id: string) => {
      if (!editor || editor.isDestroyed) return;
      let position: number | undefined;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "heading" && node.attrs.id === id)
          position = pos;
      });
      if (position === undefined) return;
      const element = editor.view.nodeDOM(position);
      if (element instanceof HTMLElement) {
        editor.commands.setTextSelection(position + 1);
        element.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    },
    [editor],
  );
  useEffect(() => {
    if (selected && mode !== "Flowchart") {
      const t = setTimeout(() => reveal(selected), 30);
      return () => clearTimeout(t);
    }
  }, [selected, mode, reveal]);
  function choose(id: string) {
    setSelected(id);
    if (mode !== "Flowchart") reveal(id);
  }
  return (
    <div className="bk-page bk-desk">
      <button className="bk-back" onClick={() => navigate("books")}>
        <ArrowLeft size={15} /> Book library
      </button>
      <header className="bk-desk-head">
        <Cover book={book} small />
        <div className="bk-desk-desc">
          <span className={"bk-badge " + book.status.toLowerCase()}>
            {book.status}
          </span>
          <h1>{book.title}</h1>
          <p>
            {book.author}
            {book.author && " · "}
            {readingLabel(book)}
          </p>
          {book.readingTotal !== null && book.readingCompleted < book.readingTotal && (
            <ReadingCheckIn key={book.id + ":" + book.readingUnit + ":" + book.readingCompleted} book={book} />
          )}
          {book.tags.length > 0 && (
            <div className="bk-tags">
              {book.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          )}
        </div>
        <button
          className="bk-button secondary"
          onClick={() => setEditing(true)}
        >
          <Pencil size={14} /> Edit book
        </button>
      </header>
      <div className="bk-view-bar">
        <div className="bk-filter" aria-label="Book view">
          {modes.map((m, i) => {
            const Icon = icons[i];
            return (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                <Icon size={15} />
                {m}
              </button>
            );
          })}
        </div>
        <div className="bk-save" role="status">
          {status === "saved" ? (
            <>
              <Check size={14} /> Saved
            </>
          ) : status === "saving" ? (
            "Saving notes…"
          ) : (
            <button title={error} onClick={() => void flush().catch(() => {})}>
              Retry saving notes
            </button>
          )}
        </div>
      </div>
      {status === "error" && (
        <p className="bk-error" role="alert">
          {error}
        </p>
      )}
      {layoutError && (
        <p className="bk-error" role="alert">
          {layoutError}{" "}
          <button onClick={() => changeLayout(layout)}>Retry</button>
        </p>
      )}
      <div
        className={"bk-desk-panes " + (mode === "Split view" ? "split" : "")}
      >
        {mode !== "Flowchart" && (
          <section className="bk-notes-panel">
            <header className="book-panel-heading">
              <span>
                <FileText size={16} /> Reading notes
              </span>
              <small>
                {items.length} {items.length === 1 ? "heading" : "headings"}
              </small>
            </header>
            <RichEditor
              value={doc}
              onChange={change}
              sourceId={book.id}
              onReady={setEditor}
            />
          </section>
        )}
        {mode !== "Notes" && (
          <Flowchart
            title={book.title}
            items={items}
            layout={layout}
            selected={selected}
            onSelect={choose}
            onLayout={changeLayout}
          />
        )}
      </div>
      {current && (
        <section className="bk-heading-detail">
          <div>
            <span className="bk-eyebrow">Selected heading</span>
            <h2>{current.title}</h2>
            {current.summary && <p>{current.summary}</p>}
          </div>
          {mode === "Flowchart" && (
            <button className="bk-back" onClick={() => setMode("Split view")}>
              Open in notes <ChevronRight size={15} />
            </button>
          )}
          {data.headings.some((h: { id: string }) => h.id === current.id) && (
            <LinkedItems entityId={current.id} />
          )}
        </section>
      )}
      <section className="bk-book-links">
        <h2>
          <BookOpen size={17} /> Book connections
        </h2>
        <LinkedItems entityId={book.id} />
      </section>
      {editing && <BookForm book={book} onClose={() => setEditing(false)} />}
    </div>
  );
}

export default function Books() {
  const { data, navigate, selection } = useWorkspace();
  const heading = data.headings.find((h: { id: string }) => h.id === selection);
  const row = data.books.find((b) => b.id === (heading?.bookId || selection));
  const book = row ? fromRow(row) : null;
  if (book && row)
    return (
      <DocumentLoader key={book.id} kind="book" id={book.id} notes={row.notes}>
        {notes => <ReadingDesk book={{ ...book, notes }} headingId={heading?.id || null} />}
      </DocumentLoader>
    );
  return (
    <BookLibrary
      creating={selection === "new"}
      onClose={() => navigate("books")}
    />
  );
}
