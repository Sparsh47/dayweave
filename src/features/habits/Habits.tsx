"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { addMonths, format, parseISO, startOfMonth } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Flame,
  ListChecks,
  NotebookPen,
  Plus,
  Search,
  SlidersHorizontal,
  Sprout,
  Target,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace";
import { HabitIcon, ActivityForm, LogSheet } from "./HabitDetails";
import { prepareEditor } from "@/components/note-editor";
import DocumentLoader from "@/components/document-loader";
import LinkedItems from "@/components/linked-items";
import {
  type ActivityRow,
  type LogRow,
  dateKey,
  validDate,
  docText,
  emptyDoc,
  monthDates,
  monthlyHabitGoals,
  streaks,
} from "./calendar";
import "./habits.css";

const fmt = (date: string, pattern: string) => format(parseISO(date), pattern);
const key = (activityId: string, date: string) => activityId + ":" + date;

type Entity = { id: string; kind: string; date?: string | null; title: string };

export default function Habits() {
  const {
    data,
    date: workspaceDate,
    setDate: selectDate,
    mutate,
    navigate,
    selection,
    openEntity,
  } = useWorkspace();
  const activities = data.activities as ActivityRow[];
  const logs = data.logs as LogRow[];
  const entities = data.entities as Entity[];
  const today = dateKey(new Date());
  const [month, setMonth] = useState(() =>
    startOfMonth(parseISO(workspaceDate)),
  );
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [manage, setManage] = useState(false);
  const [archived, setArchived] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [error, setError] = useState("");
  const scrolling = useRef<HTMLDivElement>(null);
  const todayJump = useRef(false);
  const reduced = useReducedMotion() || data.settings.motion !== "full";
  const active = useMemo(
    () =>
      [...activities]
        .filter((a) => !a.archived)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    [activities],
  );
  const days = useMemo(() => monthDates(month), [month]);
  const byCell = useMemo(
    () => new Map(logs.map((l) => [key(l.activityId, l.date), l])),
    [logs],
  );
  const activityById = useMemo(
    () => new Map(activities.map((a) => [a.id, a])),
    [activities],
  );
  const textByLog = useMemo(
    () => {
      const summaries = new Map(data.entities.filter(e => e.kind === "log").map(e => [e.id, e.summary]));
      return new Map(logs.map(l => [l.id, summaries.get(l.id) || docText(l.notes)]));
    },
    [logs, data.entities],
  );
  const visible = (
    archived ? activities.filter((a) => a.archived) : active
  ).filter((a) => !category || category === a.category);
  const categories = [...new Set(activities.map((a) => a.category))].sort();
  const cleanSearch = search.trim().toLocaleLowerCase();
  const searchResults = cleanSearch
    ? logs
        .filter(
          (l) =>
            (!category ||
              activityById.get(l.activityId)?.category === category) &&
            textByLog.get(l.id)?.toLocaleLowerCase().includes(cleanSearch),
        )
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];
  const goals = monthlyHabitGoals(visible, days, (id, date) => !!byCell.get(key(id, date))?.done);
  const history = useMemo(() => {
    const grouped = new Map<string, LogRow[]>();
    for (const log of logs) {
      const group = grouped.get(log.activityId) || [];
      group.push(log);
      grouped.set(log.activityId, group);
    }
    return new Map(
      activities.map((a) => [a.id, streaks(grouped.get(a.id) || [], today)]),
    );
  }, [activities, logs, today]);
  const selectedEntity = entities.find((e) => e.id === selection);
  const draftDate = selection?.startsWith("entry:") ? selection.slice(6, 16) : null;
  const draftActivity = selection?.slice(17);
  const draftLog = validDate(draftDate) && draftActivity && activityById.has(draftActivity)
    ? byCell.get(key(draftActivity, draftDate)) ?? {
        id: "", date: draftDate, activityId: draftActivity, done: false, notes: emptyDoc,
      }
    : null;
  const selectedLog = draftLog || logs.find(l => l.id === selection);
  const selectedActivity = selection ? activityById.get(selection) : undefined;
  const selectedDay =
    selectedEntity?.kind === "date" ? selectedEntity.date :
      selection?.startsWith("day:") && validDate(selection.slice(4)) ? selection.slice(4) : null;
  const newHabit = selection === "new";
  const showSheet = !!(
    newHabit ||
    selectedActivity ||
    selectedLog ||
    selectedDay
  );
  const close = () => navigate("habits");

  useEffect(() => {
    setMonth(startOfMonth(parseISO(workspaceDate)));
  }, [workspaceDate]);

  const detailDate = selectedLog?.date || selectedDay;
  useEffect(() => {
    if (detailDate) setMonth(startOfMonth(parseISO(detailDate)));
  }, [detailDate]);

  function scrollToToday() {
    const container = scrolling.current;
    const header = container?.querySelector<HTMLElement>('[data-today="true"]');
    if (container && header) {
      const left =
        header.getBoundingClientRect().left -
        container.getBoundingClientRect().left +
        container.scrollLeft -
        container.clientWidth * 0.6;
      container.scrollTo({ left, behavior: reduced ? "instant" : "smooth" });
    }
  }

  useEffect(() => {
    if (todayJump.current) {
      todayJump.current = false;
      scrollToToday();
    }
  }, [month]); // Scrolling waits for the new month's headers.

  async function guarded(run: () => Promise<unknown>) {
    setError("");
    try {
      await run();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save the change.",
      );
    }
  }

  async function openDay(date: string) {
    selectDate(date);
    const known = entities.find((e) => e.kind === "date" && e.date === date);
    navigate("habits", known?.id ?? "day:" + date);
  }

  async function openLog(activityId: string, date: string) {
    const known = byCell.get(key(activityId, date));
    const existing = known && !known.id.startsWith("pending-") && !known.id.startsWith("optimistic-");
    navigate("habits", existing ? known.id : "entry:" + date + ":" + activityId);
  }

  async function toggle(activityId: string, date: string) {
    const existing = byCell.get(key(activityId, date));
    const done = !existing?.done;
    await mutate("habit.setDone", { activityId, date, done }, (state) => {
      const match = state.logs.some(
        (l) => l.activityId === activityId && l.date === date,
      );
      const stamp = new Date().toISOString();
      const logs = match
        ? state.logs.map((l) =>
            l.activityId === activityId && l.date === date ? { ...l, done } : l,
          )
        : [
            ...state.logs,
            {
              id: "pending-" + key(activityId, date),
              userId:
                state.activities.find((a) => a.id === activityId)?.userId || "",
              activityId,
              date,
              done,
              notes: emptyDoc,
              createdAt: stamp,
              updatedAt: stamp,
            },
          ];
      return { ...state, logs };
    });
  }

  const tone = (activityId: string, date: string) =>
    byCell.get(key(activityId, date))?.done;
  return (
    <section className="habits-page">
      <header className="habit-page-heading">
        <div>
          <h1>Habit tracker</h1>
        </div>
        <button
          className="habit-primary"
          onClick={() => navigate("habits", "new")}
        >
          <Plus size={16} /> New habit
        </button>
      </header>
      {error && (
        <p className="habit-error" role="alert">
          {error}
        </p>
      )}
      <div className="habit-calendar-panel">
        <div className="habit-month-head">
          <div className="habit-month-control">
            <span className="habit-calendar-mark">
              <CalendarDays size={21} />
            </span>
            <h2>{format(month, "MMMM yyyy")}</h2>
            <div className="habit-arrows">
              <button
                aria-label="Previous month"
                onClick={() => setMonth(addMonths(month, -1))}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                aria-label="Next month"
                onClick={() => setMonth(addMonths(month, 1))}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          <button
            className="habit-secondary"
            onClick={() => {
              todayJump.current = true;
              selectDate(today);
              setMonth(startOfMonth(parseISO(today)));
            }}
          >
            Today
          </button>
        </div>
        <div className="habit-metrics">
          <div>
            <span>
              <ListChecks />
              Tracked habits
            </span>
            <strong>{visible.length}</strong>
          </div>
          <div>
            <span>
              <Check />
              Check-ins this month
            </span>
            <strong>{goals.checkIns}</strong>
          </div>
          <div>
            <span>
              <Target />
              Monthly goal progress
            </span>
            <strong>
              {goals.percent}
              <small>%</small>
            </strong>
          </div>
        </div>
        <div className="habit-filters">
          <label className="habit-search">
            <Search size={15} />
            <input
              aria-label="Search all journal entries"
              placeholder="Search journal entries…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => setSearch("")}>
                <X size={14} />
              </button>
            )}
          </label>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button
            className="habit-tool"
            aria-pressed={noteMode}
            onPointerEnter={prepareEditor}
            onFocus={prepareEditor}
            onClick={() => setNoteMode(!noteMode)}
          >
            <NotebookPen size={15} /> Journal mode
          </button>
          <button
            className="habit-tool"
            aria-pressed={manage}
            onClick={() => setManage(!manage)}
          >
            <SlidersHorizontal size={15} /> Manage
          </button>
        </div>
        {manage && (
          <div className="habit-manage">
            <label>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />{" "}
              Show archived habits
            </label>
            <span>Select a habit name to customize or reorder it.</span>
          </div>
        )}
        {cleanSearch ? (
          <div className="habit-results">
            {searchResults.length === 0 ? (
              <p>No journal entries match “{search.trim()}”.</p>
            ) : (
              <>
                {searchResults.map((l) => (
                  <button key={l.id} onClick={() => navigate("habits", l.id)}>
                    <div>
                      <strong>{activityById.get(l.activityId)?.name}</strong>
                      <small>{fmt(l.date, "MMM d, yyyy")}</small>
                    </div>
                    <span>{textByLog.get(l.id)}</span>
                    <ArrowRight size={15} />
                  </button>
                ))}
              </>
            )}
          </div>
        ) : visible.length === 0 ? (
          <div className="habit-empty">
            <Sprout size={30} />
            <h3>
              {archived
                ? "No archived habits"
                : category
                  ? "No habits in this category"
                  : "Start your first habit"}
            </h3>
            {!archived && !category && (
              <button
                className="habit-secondary"
                onClick={() => navigate("habits", "new")}
              >
                Add a habit
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className="habit-table-scroll"
              ref={scrolling}
              role="region"
              aria-label="Monthly habit calendar"
              tabIndex={0}
            >
              <table className="habit-grid">
                <thead>
                  <tr>
                    <th scope="col" className="habit-first">
                      Habit
                    </th>
                    {days.map((date) => (
                      <th
                        scope="col"
                        key={date}
                        data-today={date === today}
                        className={date === today ? "is-today" : ""}
                      >
                        <button
                          title={fmt(date, "EEEE, MMMM d")}
                          aria-label={`Open ${fmt(date, "MMMM d, yyyy")}`}
                          onClick={() => void guarded(() => openDay(date))}
                        >
                          <small>{fmt(date, "EEEEE")}</small>
                          {fmt(date, "d")}
                        </button>
                      </th>
                    ))}
                    <th scope="col" className="habit-end">
                      Month
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((a) => {
                    const goal = goals.byHabit.get(a.id)!;
                    return (
                      <tr key={a.id}>
                        <th scope="row" className="habit-first">
                          <button
                            className="habit-row-name"
                            onClick={() => navigate("habits", a.id)}
                          >
                            <HabitIcon habit={a} />
                            <span>
                              <strong>{a.name}</strong>
                              <small>{a.category}</small>
                            </span>
                          </button>
                        </th>
                        {days.map((date) => {
                          const l = byCell.get(key(a.id, date));
                          const hasNote = !!l && !!textByLog.get(l.id);
                          return (
                            <td
                              key={date}
                              className={date === today ? "is-today" : ""}
                            >
                              <button
                                className={`habit-cell ${l?.done ? "is-checked" : ""}`}
                                style={
                                  {
                                    "--habit-color": a.color,
                                  } as React.CSSProperties
                                }
                                aria-label={`${noteMode ? "Edit journal for" : l?.done ? "Uncheck" : "Check"} ${a.name}, ${fmt(date, "MMMM d")}${hasNote ? ", has journal entry" : ""}`}
                                aria-pressed={noteMode ? undefined : !!l?.done}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  void guarded(() => openLog(a.id, date));
                                }}
                                onClick={() =>
                                  void guarded(() =>
                                    noteMode
                                      ? openLog(a.id, date)
                                      : toggle(a.id, date),
                                  )
                                }
                              >
                                {l?.done && (
                                  <motion.span
                                    initial={reduced ? false : { scale: 0.6 }}
                                    animate={{ scale: 1 }}
                                    transition={{
                                      type: "spring",
                                      stiffness: 490,
                                      damping: 19,
                                    }}
                                  >
                                    <Check size={13} strokeWidth={2.8} />
                                  </motion.span>
                                )}
                                {hasNote && <i className="habit-note-dot" />}
                              </button>
                            </td>
                          );
                        })}
                        <td className="habit-end">
                          <strong>
                            {goal.percent}%
                          </strong>
                          <small>
                            {goal.done}/{goal.target} goal
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th className="habit-first" scope="row">
                      Daily completion
                    </th>
                    {days.map((d) => {
                      const pct =
                        visible.filter((a) => tone(a.id, d)).length /
                        visible.length;
                      return (
                        <td
                          key={d}
                          title={`${fmt(d, "MMM d")}: ${Math.round(pct * 100)}%`}
                        >
                          <span
                            className="habit-heat"
                            style={{
                              background: `color-mix(in srgb, var(--accent) ${Math.round(pct * 88 + 5)}%, var(--surface))`,
                            }}
                          />
                        </td>
                      );
                    })}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <footer className="habit-grid-foot">
              <span>
                <i /> Journal entry
              </span>
              <span>
                {noteMode
                  ? "Choose a cell to write or review a journal entry."
                  : "Choose a cell to check in. Use Journal mode to write a note."}
              </span>
            </footer>
          </>
        )}
      </div>
      {!cleanSearch && visible.length > 0 && (
        <section className="habit-streaks">
          <h2>Habit streaks</h2>
          <div className="habit-streak-grid">
            {visible.map((a) => (
              <button key={a.id} onClick={() => navigate("habits", a.id)}>
                <HabitIcon habit={a} />
                <span>
                  <strong>{a.name}</strong>
                  <small>
                    Longest · {history.get(a.id)?.longest || 0} days
                  </small>
                </span>
                <b>
                  <Flame size={15} />
                  {history.get(a.id)?.current || 0}
                  <span className="sr-only"> day current streak</span>
                </b>
              </button>
            ))}
          </div>
        </section>
      )}
      <Dialog.Root
        open={showSheet}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay asChild>
            <motion.div
              className="habit-shade"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
            />
          </Dialog.Overlay>
          <Dialog.Content asChild aria-describedby={undefined} key={selection}>
            <motion.div
              className="habit-sheet"
              initial={reduced ? false : { x: 20, opacity: 0.7 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
            >
              <div className="habit-sheet-heading">
                <Dialog.Title>
                  {newHabit
                    ? "New habit"
                    : selectedActivity
                      ? selectedActivity.name
                      : selectedLog
                        ? activityById.get(selectedLog.activityId)?.name
                        : selectedDay
                          ? fmt(selectedDay, "EEEE, MMMM d")
                          : ""}
                </Dialog.Title>
                <Dialog.Close aria-label="Close panel">
                  <X size={20} />
                </Dialog.Close>
              </div>
              {(newHabit || selectedActivity) && (
                <ActivityForm
                  habit={selectedActivity}
                  position={active.findIndex((a) => a.id === selection)}
                  total={active.length}
                  onClose={close}
                />
              )}
              {selectedLog && (
                <DocumentLoader key={selection} id={selectedLog.id} kind="log" notes={selectedLog.notes}>
                  {notes => <LogSheet log={{ ...selectedLog, notes }}
                    toggle={() => toggle(selectedLog.activityId, selectedLog.date)} />}
                </DocumentLoader>
              )}
              {selectedDay && (
                <div className="habit-sheet-body">
                  <button className="habit-jump" onClick={() => {
                    selectDate(selectedDay);
                    navigate("journal");
                  }}>
                    Open daily journal <NotebookPen size={16} />
                  </button>
                  <h3>Daily habits</h3>
                  {active.length === 0 && <p>No active habits.</p>}
                  {active.map((a) => (
                    <div className="habit-day-row" key={a.id}>
                      <button
                        className="habit-icon-button"
                        aria-label={`Toggle ${a.name}`}
                        aria-pressed={tone(a.id, selectedDay) || false}
                        onClick={() =>
                          void guarded(() => toggle(a.id, selectedDay))
                        }
                      >
                        {tone(a.id, selectedDay) ? (
                          <Check size={16} />
                        ) : (
                          <Circle size={15} />
                        )}
                      </button>
                      <button
                        className="habit-plain"
                        onClick={() =>
                          void guarded(() => openLog(a.id, selectedDay))
                        }
                      >
                        {a.name}
                        <NotebookPen size={15} />
                      </button>
                    </div>
                  ))}
                  <h3>Timetable</h3>
                  {data.slots.filter(
                    (s: { date: string }) => s.date === selectedDay,
                  ).length === 0 && <p>No blocks scheduled.</p>}
                  {data.slots
                    .filter((s: { date: string }) => s.date === selectedDay)
                    .map((s: { id: string; title: string }) => (
                      <button
                        key={s.id}
                        className="habit-jump"
                        onClick={() => openEntity(s.id)}
                      >
                        {s.title}
                        <ArrowRight size={15} />
                      </button>
                    ))}
                  {selectedEntity && <LinkedItems entityId={selectedEntity.id} />}
                </div>
              )}
            </motion.div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
