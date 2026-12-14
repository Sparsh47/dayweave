"use client";

import { useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Activity,
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Check,
  Circle,
  Coffee,
  Feather,
  Footprints,
  Leaf,
  Music,
  Pencil,
  Sprout,
  Target,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace";
import RichEditor from "@/components/rich-editor";
import LinkedItems from "@/components/linked-items";
import { type ActivityRow, type LogRow, emptyDoc } from "./calendar";
const fmt = (date: string, pattern: string) => format(parseISO(date), pattern);
const icons = {
  circle: Circle,
  sprout: Sprout,
  book: BookOpen,
  activity: Activity,
  leaf: Leaf,
  coffee: Coffee,
  pen: Feather,
  steps: Footprints,
  music: Music,
  target: Target,
};
const colors = [
  "#39816B",
  "#4975a1",
  "#98733d",
  "#865b91",
  "#9b6556",
  "#607b43",
];
export function HabitIcon({ habit }: { habit: ActivityRow }) {
  const Icon = icons[habit.icon as keyof typeof icons] || Circle;
  return (
    <span
      className="habit-icon"
      style={{
        color: habit.color,
        background: `color-mix(in srgb, ${habit.color} 13%, var(--surface))`,
      }}
    >
      <Icon size={16} aria-hidden />
    </span>
  );
}

export function ActivityForm({
  habit,
  position,
  total,
  onClose,
}: {
  habit?: ActivityRow;
  position: number;
  total: number;
  onClose: () => void;
}) {
  const { mutate, navigate } = useWorkspace();
  const [name, setName] = useState(habit?.name || "");
  const [icon, setIcon] = useState(habit?.icon || "sprout");
  const [color, setColor] = useState(habit?.color || colors[0]);
  const [category, setCategory] = useState(habit?.category || "Personal");
  const [target, setTarget] = useState(habit?.target || 20);
  const [schedule, setSchedule] = useState(!habit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save habit.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="habit-sheet-body">
      <form
        className="habit-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(async () => {
            const saved = await mutate("habit.saveActivity", {
              id: habit?.id,
              name,
              category,
              color,
              icon,
              target,
            });
            if (schedule) navigate("timetable", "new:activity:" + saved.id);
            else onClose();
          });
        }}
      >
        <label>
          Habit name
          <input
            required
            maxLength={120}
            value={name}
            placeholder="e.g. Read a chapter"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="habit-form-pair">
          <label>
            Category
            <input
              required
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </label>
          <label>
            Monthly target (days)
            <input
              required
              type="number"
              min={1}
              max={31}
              value={target}
              onChange={(e) => setTarget(e.target.valueAsNumber || 0)}
            />
          </label>
        </div>
        <fieldset>
          <legend>Icon</legend>
          <div className="habit-choices">
            {Object.entries(icons).map(([id, Icon]) => (
              <button
                type="button"
                key={id}
                aria-label={id + " icon"}
                aria-pressed={icon === id}
                onClick={() => setIcon(id)}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Color</legend>
          <div className="habit-choices">
            {colors.map((c, i) => (
              <button
                type="button"
                key={c}
                aria-label={
                  ["Forest", "Blue", "Ochre", "Plum", "Clay", "Olive"][i]
                }
                aria-pressed={color === c}
                onClick={() => setColor(c)}
              >
                <i style={{ background: c }} />
              </button>
            ))}
            <input
              type="color"
              aria-label="Custom habit color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
        </fieldset>
        {!habit && (
          <label className="habit-schedule">
            <input
              type="checkbox"
              checked={schedule}
              onChange={(e) => setSchedule(e.target.checked)}
            />{" "}
            Set time and recurrence in my timetable
          </label>
        )}
        {error && (
          <p role="alert" className="habit-error">
            {error}
          </p>
        )}
        <button className="habit-primary" disabled={busy}>
          {busy
            ? "Saving…"
            : habit
              ? "Save changes"
              : schedule
                ? "Create & schedule"
                : "Create habit"}
        </button>
      </form>
      {habit && (
        <>
          <div className="habit-management-row">
            {!habit.archived && (
              <>
                <button
                  aria-label="Move habit up"
                  disabled={busy || position <= 0}
                  onClick={() =>
                    void save(async () => {
                      await mutate("habit.reorder", {
                        id: habit.id,
                        direction: -1,
                      });
                    })
                  }
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  aria-label="Move habit down"
                  disabled={busy || position >= total - 1}
                  onClick={() =>
                    void save(async () => {
                      await mutate("habit.reorder", {
                        id: habit.id,
                        direction: 1,
                      });
                    })
                  }
                >
                  <ArrowDown size={15} />
                </button>
              </>
            )}
            <button
              disabled={busy}
              onClick={() =>
                void save(async () => {
                  await mutate("habit.archive", {
                    id: habit.id,
                    archived: !habit.archived,
                  });
                  onClose();
                })
              }
            >
              <Archive size={15} />
              {habit.archived ? "Restore habit" : "Archive habit"}
            </button>
          </div>
          <button
            className="habit-jump"
            onClick={() => navigate("timetable", "new:activity:" + habit.id)}
          >
            Schedule a linked block
            <ArrowRight size={15} />
          </button>
          <LinkedItems entityId={habit.id} />
        </>
      )}
    </div>
  );
}

export function LogSheet({
  log,
  toggle,
}: {
  log: LogRow;
  toggle: () => Promise<void>;
}) {
  const { mutate } = useWorkspace();
  const [doc, setDoc] = useState<any>(log.notes || emptyDoc);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [dirty, setDirty] = useState(false);
  const revision = useRef(0);
  const persisted = log.id && !log.id.startsWith("pending-") && !log.id.startsWith("optimistic-");
  function save() {
    setFeedback("");
    setBusy(true);
    const saving = revision.current;
    void mutate("habit.saveLog", {
      activityId: log.activityId,
      date: log.date,
      notes: doc,
    })
      .then(() => {
        if (saving !== revision.current) return;
        setDirty(false);
        setFeedback("Journal saved.");
      })
      .catch((e: Error) => setFeedback(e.message))
      .finally(() => setBusy(false));
  }
  return (
    <div className="habit-sheet-body">
      <div className="habit-entry-date">
        <span>
          <CalendarDays size={15} /> {fmt(log.date, "EEEE, MMMM d, yyyy")}
        </span>
        <button
          className="habit-secondary"
          aria-pressed={log.done}
          onClick={() =>
            void toggle().catch((e: Error) => setFeedback(e.message))
          }
        >
          {log.done ? <Check size={15} /> : <Circle size={15} />}{" "}
          {log.done ? "Completed" : "Mark done"}
        </button>
      </div>
      <h3>
        <Pencil size={16} /> Habit journal
      </h3>
      <RichEditor
        value={doc}
        onChange={(value) => {
          revision.current++;
          setDoc(value);
          setDirty(true);
          setFeedback("");
        }}
        sourceId={log.id}
      />
      <div className="habit-save-line">
        <button
          className="habit-primary"
          disabled={busy || !dirty}
          onClick={save}
        >
          {busy ? "Saving…" : "Save journal"}
        </button>
        <span role="status">{feedback}</span>
      </div>
      {persisted && <LinkedItems entityId={log.id} />}
    </div>
  );
}
