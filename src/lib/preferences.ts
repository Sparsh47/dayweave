export const defaults = {
  theme: "light",
  accent: "#285e49",
  font: "sans",
  fontScale: 100,
  density: "comfortable",
  modules: ["habits", "timetable", "books"],
  widgets: ["schedule", "habits", "book"],
  startMinute: 360,
  endMinute: 1410,
  granularity: 30,
  skipGrace: 0,
  timeFormat: "12h",
  weekStart: "monday",
  autoSync: true,
  landing: "home",
  motion: "full",
};
export type Preferences = typeof defaults;
export function readPreferences(input: unknown): Preferences {
  const clean: Record<string, unknown> = { ...defaults };
  const p = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  const enums: Record<string, string[]> = {
    theme: ["light", "dark", "dim", "paper", "contrast", "system"],
    font: ["sans", "serif", "mono"],
    density: ["compact", "comfortable", "cozy"],
    timeFormat: ["12h", "24h"],
    weekStart: ["monday", "sunday"],
    landing: ["home", "timetable", "habits", "books", "journal"],
    motion: ["full", "reduced", "none"],
  };
  for (const [name, values] of Object.entries(enums))
    if (typeof p[name] === "string" && values.includes(p[name] as string))
      clean[name] = p[name];
  for (const key of ["modules", "widgets"] as const)
    if (Array.isArray(p[key]))
      clean[key] = defaults[key].filter((s) =>
        (p[key] as unknown[]).includes(s),
      );
  if (typeof p.accent === "string" && /^#[\da-f]{6}$/i.test(p.accent))
    clean.accent = p.accent;
  for (const [key, min, max] of [
    ["startMinute", 0, 1439],
    ["endMinute", 15, 1440],
    ["skipGrace", 0, 120],
    ["fontScale", 80, 150],
  ] as const) {
    const value = p[key];
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= min &&
      value <= max
    )
      clean[key] = value;
  }
  if ([15, 30, 60].includes(p.granularity as number))
    clean.granularity = p.granularity;
  if (typeof p.autoSync === "boolean") clean.autoSync = p.autoSync;
  if (Number(clean.endMinute) <= Number(clean.startMinute))
    throw new Error("The end of your day must come after its start.");
  return clean as Preferences;
}
