import test from "node:test";
import assert from "node:assert/strict";
import { parseISO } from "date-fns";
import {
  monthDates,
  streaks,
  validDate,
  docText,
} from "../src/features/habits/calendar";

test("month columns honor Gregorian leap years and civil boundaries", () => {
  for (const [str, count] of [
    ["2000-02-15", 29],
    ["2100-02-08", 28],
    ["2024-04-18", 30],
    ["2025-03-01", 31],
  ] as const) {
    const days = monthDates(parseISO(str));
    assert.equal(days.length, count);
    assert.equal(days[0], str.slice(0, 7) + "-01");
    assert.equal(days.at(-1), str.slice(0, 7) + "-" + count);
  }
  assert.equal(validDate("2025-02-29"), false);
  assert.equal(validDate("2024-02-29"), true);
});
test("streaks cross DST and month boundaries and ignore future entries", () => {
  const logs = [
    "2024-03-09",
    "2024-03-10",
    "2024-03-11",
    "2024-04-03",
    "2024-04-05",
  ].map((date) => ({ date, done: true }));
  assert.deepEqual(streaks(logs, "2024-04-04"), { current: 1, longest: 3 });
  assert.deepEqual(streaks(logs, "2024-04-07"), { current: 0, longest: 3 });
});
test("journal search includes inline labels and image descriptions", () => {
  assert.match(
    docText({
      content: [
        { type: "image", attrs: { alt: "Research sketch" } },
        { type: "wikiLink", attrs: { label: "Field guide" } },
      ],
    }),
    /Research sketch Field guide/,
  );
});

test("monthly goals use actual check-ins, cap excess credit per habit, and fit short months", async () => {
  const { monthlyHabitGoals } = await import("../src/features/habits/calendar");
  const days = monthDates(parseISO("2025-02-15"));
  const habits = [{ id: "reading", target: 2 }, { id: "movement", target: 31 }];
  const checked = (id: string, day: string) => Number(day.slice(-2)) <= (id === "reading" ? 5 : 14);
  const goals = monthlyHabitGoals(habits, days, checked);
  assert.deepEqual(goals.byHabit.get("reading"), { done: 5, target: 2, percent: 100 });
  assert.deepEqual(goals.byHabit.get("movement"), { done: 14, target: 28, percent: 50 });
  assert.equal(goals.checkIns, 19);
  assert.equal(goals.percent, 53);
  assert.equal(monthlyHabitGoals([habits[0]], days, checked).percent, 100);
  assert.equal(monthlyHabitGoals([], days, checked).percent, 0);
});
