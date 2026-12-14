import type {
  Activity,
  Book,
  BookHeading,
  DayTemplate,
  Entity,
  EntityLink,
  HabitLog,
  TaskRule,
  TimeSlot,
} from "@prisma/client";
import type { Preferences } from "./preferences";

type Row<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] };
export type View = "home" | "habits" | "timetable" | "books" | "journal" | "settings";
export const views: View[] = [
  "home",
  "habits",
  "timetable",
  "books",
  "journal",
  "settings",
];
export type WorkspaceData = {
  settings: Preferences;
  activities: Row<Activity>[];
  logs: Row<HabitLog>[];
  books: Row<Book>[];
  headings: Row<BookHeading>[];
  slots: Row<TimeSlot>[];
  rules: Row<TaskRule>[];
  templates: Row<DayTemplate>[];
  entities: (Row<Entity> & { truncated?: boolean })[];
  links: Row<EntityLink>[];
};
