"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  ArchiveRestore,
  CalendarDays,
  Bell,
  Check,
  ChevronDown,
  Download,
  FileJson,
  FileText,
  LayoutDashboard,
  Palette,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useWorkspace } from "@/components/workspace";
import { formatClock } from "@/features/timetable/engine";
import type { Preferences } from "@/lib/preferences";
import "./settings.css";
import DeviceSettings from "./DeviceSettings";

const sections = [
  { key: "appearance", label: "Appearance", icon: Palette },
  { key: "workspace", label: "Workspace", icon: LayoutDashboard },
  { key: "schedule", label: "Schedule", icon: CalendarDays },
  { key: "device", label: "App & reminders", icon: Bell },
  { key: "backup", label: "Backup & restore", icon: ArchiveRestore },
] as const;
const themes = [
  ["light", "Light", "#f7f8f2", "#e8eee4", "#39715a"],
  ["dark", "Dark", "#202925", "#34433b", "#9bc9a6"],
  ["dim", "Soft dim", "#394141", "#4e5a57", "#adcbac"],
  ["paper", "Warm paper", "#f3ecdb", "#e2d7be", "#7d683e"],
  ["contrast", "High contrast", "#fafbf6", "#d3ded2", "#16251b"],
  ["system", "System", "#f5f6ed", "#38433c", "#72927a"],
];
const accentChoices = [
  ["#285e49", "Forest"],
  ["#306d78", "Teal"],
  ["#51538b", "Indigo"],
  ["#7b5377", "Plum"],
  ["#98583d", "Terracotta"],
];

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="dw-pref-row">
      <div>
        <p className="dw-pref-label">{title}</p>
        {hint && <p className="dw-pref-hint">{hint}</p>}
      </div>
      <div className="dw-pref-control">{children}</div>
    </div>
  );
}
function Select({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string | number;
  choices: (string | number)[][];
  onChange: (v: string) => void;
}) {
  return (
    <label className="dw-pref-select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {choices.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={15} aria-hidden />
    </label>
  );
}
function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="dw-pref-switch"
      onClick={onChange}
    >
      <span />
    </button>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dw-pref-panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function Backup() {
  const { refresh } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function restore() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Restore failed.");
      setFile(null);
      await refresh();
      setMessage(
        `Restored ${result.restored} workspace ${result.restored === 1 ? "item" : "items"}.`,
      );
    } catch (e) {
      setFile(null);
      setMessage(
        e instanceof Error ? e.message : "Could not restore this file.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Panel title="Export your workspace">
        <Row
          title="JSON backup"
          hint="All records, rich-text notes, links, templates, and preferences in a single file."
        >
          <a className="dw-pref-action" href="/api/backup?format=json" download>
            <FileJson size={15} /> Export JSON <Download size={14} />
          </a>
        </Row>
        <Row
          title="Markdown archive"
          hint="A linked collection of readable notes plus the complete JSON backup."
        >
          <a
            className="dw-pref-action"
            href="/api/backup?format=markdown"
            download
          >
            <FileText size={15} /> Export Markdown <Download size={14} />
          </a>
        </Row>
      </Panel>
      <Panel title="Restore a backup">
        <Row
          title="Import workspace"
          hint="Choose a Dayweave JSON file or Markdown ZIP archive."
        >
          <button
            className="dw-pref-action"
            onClick={() => input.current?.click()}
          >
            <Upload size={15} /> Choose backup
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept=".json,.zip,application/json,application/zip"
            aria-label="Dayweave backup file"
            onChange={(e) => {
              setMessage("");
              setFile(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />
        </Row>
        {message && (
          <p className="dw-pref-result" role="status">
            {message}
          </p>
        )}
      </Panel>
      <Dialog.Root
        open={!!file}
        onOpenChange={(open) => {
          if (!open && !busy) setFile(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dw-pref-overlay" />
          <Dialog.Content className="dw-pref-dialog">
            <Dialog.Close
              disabled={busy}
              className="dw-pref-x"
              aria-label="Close"
            >
              <X size={18} />
            </Dialog.Close>
            <ArchiveRestore size={24} />
            <Dialog.Title>Restore this workspace?</Dialog.Title>
            <Dialog.Description>
              Importing <strong>{file?.name}</strong> will replace your current
              daily journal, habits, timetable, books, links, and preferences. Export a backup
              first if you want to keep them.
            </Dialog.Description>
            <div className="dw-pref-dialog-actions">
              <Dialog.Close disabled={busy} className="dw-pref-action">
                Cancel
              </Dialog.Close>
              <button
                disabled={busy}
                className="dw-pref-primary"
                onClick={restore}
              >
                {busy ? "Restoring…" : "Restore workspace"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

export default function Settings() {
  const { data, mutate } = useWorkspace();
  const prefs = data.settings;
  const [section, setSection] =
    useState<(typeof sections)[number]["key"]>("appearance");
  function save(patch: Partial<Preferences>) {
    void mutate("settings.save", patch, (before) => ({
      ...before,
      settings: { ...before.settings, ...patch },
    })).catch(() => {});
  }
  function toggle(key: "widgets" | "modules", id: string) {
    save({
      [key]: prefs[key].includes(id)
        ? prefs[key].filter((x) => x !== id)
        : [...prefs[key], id],
    });
  }
  const timeChoices = Array.from({ length: 97 }, (_, i) => [
    i * 15,
    i === 96 ? "Midnight (end of day)" : formatClock(i * 15, prefs.timeFormat),
  ]);
  return (
    <section className="dw-settings" aria-label="Settings and personalization">
      <header className="dw-settings-header">
        <h1>Settings</h1>
        <p>Personalize your workspace and manage your data.</p>
      </header>
      <div className="dw-pref-nav" role="group" aria-label="Settings sections">
        {sections.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            aria-pressed={section === key}
            onClick={() => setSection(key)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      {section === "appearance" && (
        <>
          <Panel title="Theme">
            <div className="dw-pref-themes" role="group" aria-label="Theme">
              {themes.map(([key, label, bg, rail, ink]) => (
                <button
                  key={key}
                  className="dw-pref-theme"
                  aria-pressed={prefs.theme === key}
                  onClick={() => save({ theme: key })}
                  style={
                    {
                      "--sample-bg": bg,
                      "--sample-rail": rail,
                      "--sample-ink": ink,
                    } as CSSProperties
                  }
                >
                  <span className="dw-pref-sample" aria-hidden>
                    <i />
                    <b />
                    <em />
                    <small />
                  </span>
                  <span className="dw-pref-choice-label">
                    {label}
                    {prefs.theme === key && <Check size={14} />}
                  </span>
                </button>
              ))}
            </div>
            <Row title="Accent color">
              <div className="dw-pref-swatches">
                {accentChoices.map(([value, label]) => (
                  <button
                    key={value}
                    aria-label={`${label} accent`}
                    title={label}
                    aria-pressed={prefs.accent.toLowerCase() === value}
                    style={{ background: value }}
                    onClick={() => save({ accent: value })}
                  >
                    {prefs.accent.toLowerCase() === value && (
                      <Check size={14} />
                    )}
                  </button>
                ))}
                <label className="dw-pref-custom" title="Custom accent color">
                  <Settings2 size={15} />
                  <input
                    type="color"
                    aria-label="Custom accent color"
                    value={prefs.accent}
                    onChange={(e) => save({ accent: e.target.value })}
                  />
                </label>
              </div>
            </Row>
          </Panel>
          <Panel title="Type & motion">
            <Row title="Font family">
              <Select
                label="Font family"
                value={prefs.font}
                choices={[
                  ["sans", "Sans serif"],
                  ["serif", "Serif"],
                  ["mono", "Monospace"],
                ]}
                onChange={(font) => save({ font })}
              />
            </Row>
            <Row title="Text size">
              <Select
                label="Text size"
                value={prefs.fontScale}
                choices={[80, 90, 100, 110, 120, 130, 140, 150].map((n) => [
                  n,
                  `${n}%`,
                ])}
                onChange={(n) => save({ fontScale: Number(n) })}
              />
            </Row>
            <Row
              title="Animations"
              hint="Full motion respects your device’s reduced-motion preference."
            >
              <Select
                label="Animations"
                value={prefs.motion}
                choices={[
                  ["full", "Full"],
                  ["reduced", "Reduced"],
                  ["none", "Off"],
                ]}
                onChange={(motion) => save({ motion })}
              />
            </Row>
          </Panel>
        </>
      )}
      {section === "workspace" && (
        <>
          <Panel title="Layout">
            <Row title="Interface density">
              <Select
                label="Interface density"
                value={prefs.density}
                choices={[
                  ["compact", "Compact"],
                  ["comfortable", "Comfortable"],
                  ["cozy", "Cozy"],
                ]}
                onChange={(density) => save({ density })}
              />
            </Row>
            <Row
              title="Start page"
              hint="The page that opens when you visit Dayweave."
            >
              <Select
                label="Start page"
                value={prefs.landing}
                choices={[
                  ["home", "Overview"],
                  ["journal", "Journal"],
                  ["habits", "Habits"],
                  ["timetable", "Timetable"],
                  ["books", "Books"],
                ]}
                onChange={(landing) => save({ landing })}
              />
            </Row>
          </Panel>
          <Panel title="Sidebar modules">
            {[
              ["habits", "Habits"],
              ["timetable", "Timetable"],
              ["books", "Books"],
            ].map(([key, label]) => (
              <Row key={key} title={label}>
                <Switch
                  label={`Show ${label} in sidebar`}
                  checked={prefs.modules.includes(key)}
                  onChange={() => toggle("modules", key)}
                />
              </Row>
            ))}
          </Panel>
          <Panel title="Dashboard widgets">
            {[
              ["schedule", "Today’s schedule"],
              ["habits", "Active habits"],
              ["book", "Current book"],
            ].map(([key, label]) => (
              <Row key={key} title={label}>
                <Switch
                  label={`Show ${label} on dashboard`}
                  checked={prefs.widgets.includes(key)}
                  onChange={() => toggle("widgets", key)}
                />
              </Row>
            ))}
          </Panel>
        </>
      )}
      {section === "schedule" && (
        <>
          <Panel title="Calendar">
            <Row title="Start of the week">
              <Select
                label="Start of the week"
                value={prefs.weekStart}
                choices={[
                  ["monday", "Monday"],
                  ["sunday", "Sunday"],
                ]}
                onChange={(weekStart) => save({ weekStart })}
              />
            </Row>
            <Row title="Clock format">
              <Select
                label="Clock format"
                value={prefs.timeFormat}
                choices={[
                  ["12h", "12-hour"],
                  ["24h", "24-hour"],
                ]}
                onChange={(timeFormat) => save({ timeFormat })}
              />
            </Row>
          </Panel>
          <Panel title="Daily timetable">
            <Row title="Day starts at">
              <Select
                label="Day starts at"
                value={prefs.startMinute}
                choices={timeChoices.filter(
                  ([v]) => Number(v) < prefs.endMinute,
                )}
                onChange={(v) => save({ startMinute: Number(v) })}
              />
            </Row>
            <Row title="Day ends at">
              <Select
                label="Day ends at"
                value={prefs.endMinute}
                choices={timeChoices.filter(
                  ([v]) => Number(v) > prefs.startMinute,
                )}
                onChange={(v) => save({ endMinute: Number(v) })}
              />
            </Row>
            <Row title="Time slot length">
              <Select
                label="Time slot length"
                value={prefs.granularity}
                choices={[15, 30, 60].map((n) => [n, `${n} minutes`])}
                onChange={(v) => save({ granularity: Number(v) })}
              />
            </Row>
            <Row
              title="Skip grace period"
              hint="Wait this long after a block ends before displaying it as skipped."
            >
              <Select
                label="Skip grace period"
                value={prefs.skipGrace}
                choices={[0, 5, 15, 30, 60, 120].map((n) => [
                  n,
                  n ? `${n} minutes` : "Immediately",
                ])}
                onChange={(v) => save({ skipGrace: Number(v) })}
              />
            </Row>
            <Row
              title="Check off linked habits"
              hint="Completing a timetable block also marks its linked habit done for that day."
            >
              <Switch
                label="Check off linked habits"
                checked={prefs.autoSync}
                onChange={() => save({ autoSync: !prefs.autoSync })}
              />
            </Row>
          </Panel>
        </>
      )}
      {section === "device" && <DeviceSettings />}
      {section === "backup" && <Backup />}
    </section>
  );
}
