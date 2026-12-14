"use client";
import { useState, useEffect } from "react";
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addMonths,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspace } from "./workspace";
import { localDateKey } from "@/features/timetable/engine";
export default function SidebarCalendar() {
  const { date, setDate, data } = useWorkspace();
  const [month, setMonth] = useState(startOfMonth(parseISO(date)));
  useEffect(() => setMonth(startOfMonth(parseISO(date))), [date]);
  const [today, setToday] = useState("");
  useEffect(() => setToday(localDateKey()), []);
  const opts = {
    weekStartsOn: (data.settings.weekStart === "sunday" ? 0 : 1) as 0 | 1,
  };
  const days = eachDayOfInterval({
    start: startOfWeek(month, opts),
    end: endOfWeek(endOfMonth(month), opts),
  });
  const recorded = new Set(data.entities.filter(e => e.kind === "date" && e.summary).map(e => e.date));
  const labels = opts.weekStartsOn
    ? ["M", "T", "W", "T", "F", "S", "S"]
    : ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <section className="mini-calendar" aria-label="Workspace calendar">
      <header>
        <strong>{format(month, "MMMM yyyy")}</strong>
        <div>
          <button
            aria-label="Previous calendar month"
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="Next calendar month"
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </header>
      <div className="mini-grid">
        {labels.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          return (
            <button
              key={key}
              aria-label={format(day, "EEEE, MMMM d, yyyy")}
              aria-pressed={key === date}
              data-journal={recorded.has(key) || undefined}
              title={recorded.has(key) ? "Journal entry" : undefined}
              className={
                key === date
                  ? "selected"
                  : day.getMonth() !== month.getMonth()
                    ? "outside"
                    : key === today
                      ? "today"
                      : ""
              }
              onClick={() => setDate(key)}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </section>
  );
}
