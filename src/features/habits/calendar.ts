import { goalPercent } from "@/lib/progress";
import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
} from "date-fns";

export type ActivityRow = {
  id: string;
  name: string;
  icon: string;
  color: string;
  category: string;
  target: number;
  position: number;
  archived: boolean;
};
export type LogRow = {
  id: string;
  activityId: string;
  date: string;
  done: boolean;
  notes: unknown;
};
export type RichNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
};

export const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };

export function dateKey(day: Date) {
  return format(day, "yyyy-MM-dd");
}

export function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isValid(parseISO(value)) &&
    dateKey(parseISO(value)) === value
  );
}

export function monthDates(month: Date) {
  return eachDayOfInterval({
    start: startOfMonth(month),
    end: endOfMonth(month),
  }).map(dateKey);
}

// Keep mentions and image descriptions in the search text too.
export function docText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { type, text, attrs, content } = node as RichNode;
  if (typeof text === "string") return text;
  if (type === "image") return String(attrs?.alt || "Image");
  if (attrs?.label && !content?.length) return String(attrs.label);
  return Array.isArray(content) ? content.map(docText).join(" ").trim() : "";
}

export function streaks(
  records: Pick<LogRow, "done" | "date">[],
  today: string,
) {
  const completed = [
    ...new Set(
      records.filter((r) => r.done && r.date <= today).map((r) => r.date),
    ),
  ].sort();
  let longest = 0;
  let run = 0;
  let previous = "";
  for (const date of completed) {
    run =
      previous &&
      differenceInCalendarDays(parseISO(date), parseISO(previous)) === 1
        ? run + 1
        : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  const yesterday = dateKey(addDays(parseISO(today), -1));
  return { current: previous && previous >= yesterday ? run : 0, longest };
}

export function monthlyHabitGoals(
  habits: Pick<ActivityRow, "id" | "target">[],
  days: string[],
  checked: (activityId: string, date: string) => boolean,
) {
  const byHabit = new Map<string, { done: number; target: number; percent: number }>();
  let checkIns = 0;
  let earned = 0;
  let possible = 0;
  for (const habit of habits) {
    const done = days.filter(date => checked(habit.id, date)).length;
    const target = Math.min(habit.target, days.length);
    byHabit.set(habit.id, { done, target, percent: goalPercent(done, target) });
    checkIns += done;
    earned += Math.min(done, target);
    possible += target;
  }
  return { byHabit, checkIns, percent: goalPercent(earned, possible) };
}
