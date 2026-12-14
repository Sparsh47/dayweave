"use client";
import { readingLabel } from "@/features/books/progress";
import { useEffect, useState } from "react";
import { format, parseISO, addDays } from "date-fns";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  CalendarDays,
  Clock3,
  Footprints,
  Leaf,
  Plus,
  Sun,
  NotebookPen,
  Circle,
  Coffee,
  Activity,
  Music,
  Target,
  Sprout,
  LibraryBig,
  ListChecks,
  ChevronRight,
  CalendarRange,
} from "lucide-react";
import { useWorkspace } from "./workspace";
import {
  formatClock,
  formatDuration,
  localDateKey,
  slotState,
} from "@/features/timetable/engine";
const habitIcons: Record<string, typeof Clock3> = {
  pen: NotebookPen,
  steps: Footprints,
  book: BookOpen,
  leaf: Leaf,
  sprout: Sprout,
  circle: Circle,
  coffee: Coffee,
  activity: Activity,
  music: Music,
  target: Target,
};
function Stat({
  title,
  value,
  caption,
  icon: Icon,
  tone,
  visual,
  onClick,
}: {
  title: string;
  value: React.ReactNode;
  caption: string;
  icon: typeof Clock3;
  tone: string;
  visual: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button className={"stat-card " + tone} onClick={onClick}>
      <span className="stat-label">
        <span className="stat-symbol">
          <Icon size={15} />
        </span>
        {title}
        <ArrowUpRight size={14} className="stat-link" />
      </span>
      <span className="stat-body">
        <b>{value}</b>
        {visual}
      </span>
      <small>{caption}</small>
    </button>
  );
}
export default function Dashboard() {
  const { data, date, setDate, navigate, mutate, openEntity } = useWorkspace();
  const [now, setNow] = useState<Date | null>(null),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const day = parseISO(date),
    today = now !== null && date === localDateKey(now);
  const activities = data.activities.filter((a) => !a.archived),
    logs = data.logs.filter((l) => l.date === date);
  const completed = activities.filter((a) =>
    logs.some((l) => l.activityId === a.id && l.done),
  ).length;
  const slots = data.slots.filter((s) => s.date === date),
    timed = slots.filter((s) => s.startMinute !== null);
  const minutes = timed.reduce((n, s) => n + s.duration, 0);
  const done = slots.filter((s) => s.done).length,
    book = data.books.find((b) => b.status === "Reading");
  const allEmpty =
    !data.activities.length && !data.slots.length && !data.books.length &&
    !data.entities.some(e => e.kind === "date" && e.summary);
  const hist = Array.from(
    { length: 7 },
    (_, i) => {
      const key = localDateKey(addDays(day, i - 6));
      return data.logs.filter(l => l.date === key && l.done).length;
    },
  );
  const widgets = data.settings.widgets;
  const current = now
    ? timed.find((s) => slotState(s, date, now) === "Active")
    : undefined;
  const next = now
    ? timed.find((s) => slotState(s, date, now) === "Upcoming")
    : undefined;
  const highlighted = current || next;
  const go = (id: "habits" | "timetable" | "books") => navigate(id);
  const clock = (min: number) => formatClock(min, data.settings.timeFormat);
  const chooseDate = (newDate: string) => {
    if (newDate) setDate(newDate);
  };
  return (
    <section className="overview">
      <div className="overview-hero">
        <img
          src="/brand/landscape.svg"
          className="hero-art"
          alt=""
          aria-hidden="true"
        />
        <div className="hero-content">
          <span className="hero-date">
            <Sun size={15} />
            {format(day, "EEEE, MMMM d, yyyy")}
          </span>
          <h1>Daily overview</h1>
          {highlighted ? (
            <button
              className="hero-next"
              onClick={() => openEntity(highlighted.id)}
            >
              {current ? "In progress" : "Up next"} <span>·</span>{" "}
              {highlighted.title} <span>·</span>{" "}
              {clock(highlighted.startMinute!)} <ArrowUpRight size={13} />
            </button>
          ) : (
            <p>
              {slots.length
                ? done === slots.length
                  ? "You’ve completed every block for this day."
                  : formatDuration(minutes) +
                    " planned across " +
                    slots.length +
                    " blocks."
                : "Plan your first block or check in on a habit."}
            </p>
          )}
        </div>
      </div>
      <div className="section-bar">
        <h2>At a glance</h2>
        <label className="day-select">
          <CalendarDays size={14} />
          {today ? "Today" : format(day, "MMM d")}
          <input
            type="date"
            value={date}
            aria-label="Choose overview date"
            onChange={(e) => chooseDate(e.target.value)}
          />
        </label>
      </div>
      <div className="stats-grid">
        <Stat
          title="Planned time"
          icon={Clock3}
          tone="forest"
          value={formatDuration(minutes)}
          caption={
            slots.length +
            " " +
            (slots.length === 1 ? "block" : "blocks") +
            " on the timetable"
          }
          onClick={() => go("timetable")}
          visual={
            <span className="time-chart" aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => {
                const hour = i + 6;
                const filled = timed.reduce(
                  (n, s) =>
                    n +
                    Math.max(
                      0,
                      Math.min(s.startMinute! + s.duration, (hour + 1) * 60) -
                        Math.max(s.startMinute!, hour * 60),
                    ),
                  0,
                );
                return (
                  <i
                    key={hour}
                    style={{ height: Math.max(3, Math.min(28, filled * 0.45)) }}
                  />
                );
              })}
            </span>
          }
        />
        <Stat
          title="Habit check-ins"
          icon={ListChecks}
          tone="clay"
          value={
            <>
              {completed}
              <em> / {activities.length}</em>
            </>
          }
          caption="Completed for the day"
          onClick={() => go("habits")}
          visual={
            <span
              className="habit-bars"
              title="Completed habits over seven days"
            >
              {hist.map((v, i) => (
                <i
                  key={i}
                  style={{
                    height: Math.max(3, (28 * v) / Math.max(1, ...hist)),
                  }}
                />
              ))}
            </span>
          }
        />
        <Stat
          title="Reading shelf"
          icon={LibraryBig}
          tone="lilac"
          value={
            <>
              {data.books.length}
              <em> {data.books.length === 1 ? "book" : "books"}</em>
            </>
          }
          caption={
            data.books.filter((b) => b.status === "Reading").length +
            " currently reading"
          }
          onClick={() => go("books")}
          visual={
            <span className="shelf-glyph" aria-hidden="true">
              <LibraryBig size={37} strokeWidth={1.25} />
            </span>
          }
        />
      </div>
      {allEmpty && (
        <div className="sample-banner">
          <div>
            <Sprout size={17} />
            <span>Start with your own entries or explore a sample day.</span>
          </div>
          <button
            className="text-button"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                await mutate("sample.add", { date });
              } catch {
              } finally {
                setLoading(false);
              }
            }}
          >
            {loading ? "Loading…" : "Load sample day"} <ArrowRight size={14} />
          </button>
        </div>
      )}
      <div className="overview-columns">
        {widgets.includes("schedule") && (
          <section className="panel schedule-panel">
            <header className="panel-header">
              <div>
                <span className="small-label">
                  <i className="section-mark" />
                  Timetable
                </span>
                <h2>{today ? "Today’s schedule" : "Daily schedule"}</h2>
              </div>
              <button
                className="panel-action"
                aria-label="Open timetable"
                onClick={() => go("timetable")}
              >
                <ArrowUpRight size={16} />
              </button>
            </header>
            <div className="schedule-summary">
              <CalendarRange size={14} />
              {slots.length} planned<span>·</span>
              <CheckCheck size={15} />
              {done} done
            </div>
            <div className="agenda">
              {slots.slice(0, 6).map((s) => {
                const state = (
                  now
                    ? slotState(s, date, now, data.settings.skipGrace)
                    : s.done
                      ? "Done"
                      : "Planned"
                ).toLowerCase();
                return (
                  <button
                    className={"agenda-row " + state}
                    key={s.id}
                    onClick={() => openEntity(s.id)}
                  >
                    <span className="agenda-time">
                      {s.startMinute === null
                        ? "Flexible"
                        : clock(s.startMinute)}
                    </span>
                    <span className="agenda-marker">
                      <i />
                    </span>
                    <span className="agenda-description">
                      <strong>{s.title}</strong>
                      <small>
                        {s.category} <span>·</span> {formatDuration(s.duration)}
                      </small>
                    </span>
                    <span className={"state-chip " + state}>
                      {state === "done" && <Check size={10} />} {state}
                    </span>
                  </button>
                );
              })}
              {!slots.length && (
                <div className="empty-state">
                  <CalendarDays />
                  <p>Your timetable is open.</p>
                  <button
                    className="text-button"
                    onClick={() => navigate("timetable", "new")}
                  >
                    Plan a block <Plus size={14} />
                  </button>
                </div>
              )}
            </div>
            <button className="panel-footer" onClick={() => go("timetable")}>
              Open timetable <ArrowRight size={14} />
            </button>
          </section>
        )}
        <div className="overview-right">
          {widgets.includes("habits") && (
            <section className="panel habit-panel">
              <header className="panel-header">
                <div>
                  <span className="small-label">
                    <i className="section-mark clay" />
                    Habit tracker
                  </span>
                  <h2>Daily check-in</h2>
                </div>
                <button
                  className="panel-action"
                  aria-label="Open habit tracker"
                  onClick={() => go("habits")}
                >
                  <ArrowUpRight size={16} />
                </button>
              </header>
              <div className="habit-list">
                {activities.slice(0, 5).map((a) => {
                  const log = logs.find((l) => l.activityId === a.id),
                    checked = !!log?.done;
                  const Icon = habitIcons[a.icon] || Circle;
                  return (
                    <button
                      key={a.id}
                      role="checkbox"
                      aria-checked={checked}
                      className={"home-habit " + (checked ? "is-done" : "")}
                      onClick={() => {
                        void mutate(
                          "habit.setDone",
                          { activityId: a.id, date, done: !checked },
                          (d) => {
                            const old = d.logs.find(
                              (l) => l.activityId === a.id && l.date === date,
                            );
                            return {
                              ...d,
                              logs: old
                                ? d.logs.map((l) =>
                                    l.id === old.id
                                      ? { ...l, done: !checked }
                                      : l,
                                  )
                                : [
                                    ...d.logs,
                                    {
                                      id: "optimistic-" + a.id,
                                      userId: a.userId,
                                      activityId: a.id,
                                      date,
                                      done: !checked,
                                      notes: {},
                                      createdAt: "",
                                      updatedAt: "",
                                    },
                                  ],
                            };
                          },
                        ).catch(() => {});
                      }}
                    >
                      <span
                        className="habit-pict"
                        style={{
                          color: a.color,
                          background:
                            "color-mix(in srgb," +
                            a.color +
                            " 13%, var(--surface))",
                        }}
                      >
                        <Icon size={17} />
                      </span>
                      <span>{a.name}</span>
                      <motion.i
                        className="habit-check"
                        animate={{ scale: checked ? [0.85, 1.12, 1] : 1 }}
                      >
                        {checked && <Check size={13} strokeWidth={2.5} />}
                      </motion.i>
                    </button>
                  );
                })}
                {!activities.length && (
                  <div className="empty-state small">
                    <p>What would you like to practice?</p>
                    <button
                      className="text-button"
                      onClick={() => navigate("habits", "new")}
                    >
                      Create a habit <Plus size={14} />
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
          {widgets.includes("book") && (
            <section className="panel reading-panel">
              <div className="reading-head">
                <span className="small-label">
                  <i className="section-mark lilac" />
                  Currently reading
                </span>
                <button
                  aria-label="Open book library"
                  className="icon-button"
                  onClick={() => go("books")}
                >
                  <ArrowUpRight size={16} />
                </button>
              </div>
              {book ? (
                <button
                  className="reading-book"
                  onClick={() => openEntity(book.id)}
                >
                  {book.cover ? (
                    <img className="mini-book" src={book.cover} alt="" />
                  ) : (
                    <span className="mini-book book-fallback">
                      <BookOpen size={26} />
                    </span>
                  )}
                  <span>
                    <strong>{book.title}</strong>
                    <small>{book.author}</small>
                    <span className="reading-progress" title={readingLabel(book)}>
                      <i>
                        <b style={{ width: book.progress + "%" }} />
                      </i>
                      {readingLabel(book)}
                    </span>
                  </span>
                  <ChevronRight size={14} />
                </button>
              ) : (
                <button
                  className="text-button"
                  onClick={() => navigate("books", "new")}
                >
                  Add a book <Plus size={14} />
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
