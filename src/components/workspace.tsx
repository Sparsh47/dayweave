"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MotionConfig } from "framer-motion";
import { X } from "lucide-react";
import type { View, WorkspaceData } from "@/lib/workspace-data";
import { accentColors } from "@/lib/contrast";
import { views } from "@/lib/workspace-data";
import { applyChange } from "@/lib/workspace-changes";
import { localDateKey, validDateKey, occursOn, type Recurrence } from "@/features/timetable/engine";
export type { WorkspaceData, View } from "@/lib/workspace-data";
type Transform = (data: WorkspaceData) => WorkspaceData;
type Context = {
  data: WorkspaceData;
  date: string;
  setDate: (date: string) => void;
  view: View;
  selection: string | null;
  navigate: (view: View, selection?: string | null) => void;
  openEntity: (id: string) => void;
  mutate: (
    action: string,
    payload: Record<string, any>,
    optimistic?: Transform,
  ) => Promise<any>;
  refresh: () => Promise<void>;
  local: boolean;
  email: string;
  notify: (message: string) => void;
};
const Workspace = createContext<Context | null>(null);
export function useWorkspace() {
  const context = useContext(Workspace);
  if (!context) throw new Error("Open a Dayweave workspace first.");
  return context;
}
async function request(path: string, init?: RequestInit) {
  const res = await fetch(path, { cache: "no-store", ...init });
  if (res.status === 401) {
    window.location.assign("/");
    throw new Error("Your session has ended.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(body.error || "Your workspace could not be reached.");
  return body;
}
export function WorkspaceProvider({
  initial,
  initialDate,
  initialView,
  initialSelection,
  local,
  email,
  children,
}: {
  initial: WorkspaceData;
  initialDate: string;
  initialView?: string;
  initialSelection: string | null;
  local: boolean;
  email: string;
  children: ReactNode;
}) {
  const [data, setData] = useState(initial);
  const base = useRef(initial);
  const pending = useRef(new Map<symbol, Transform>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [date, setDay] = useState(initialDate),
    dateRef = useRef(initialDate);
  const [view, setView] = useState<View>(
    views.includes(initialView as View) ? initialView as View : initial.settings.landing as View,
  );
  const [selection, setSelection] = useState<string | null>(initialSelection);
  const [notice, notify] = useState("");
  const version = useRef(0);
  const paint = useCallback(
    () =>
      setData(
        Array.from(pending.current.values()).reduce(
          (state, patch) => patch(state),
          base.current,
        ),
      ),
    [],
  );
  const lastRead = useRef(0);
  const refresh = useCallback(async () => {
    const rev = ++version.current;
    const read = async () => {
      if (rev !== version.current) return;
      const next = await request(
        "/api/workspace?compact=1&date=" + encodeURIComponent(dateRef.current),
      );
      if (rev === version.current) {
        base.current = next;
        lastRead.current = Date.now();
        paint();
      }
    };
    // A late refresh must never overwrite a more recent confirmed save.
    const work = queue.current.then(read, read);
    queue.current = work.catch(() => {});
    return work;
  }, [paint]);
  useEffect(() => {
    lastRead.current = Date.now();
    function onFocus() {
      if (Date.now() - lastRead.current > 60_000)
        void refresh().catch(e => notify(e.message));
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  const setDate = useCallback(
    (value: string) => {
      if (!validDateKey(value) || dateRef.current === value) return;
      setDay(value);
      dateRef.current = value;
      const url = new URL(location.href);
      url.searchParams.set("date", value);
      history.replaceState(null, "", url);
      const snapshot = base.current;
      const existing = new Set(snapshot.slots.filter(s => s.date === value).map(s => s.ruleId));
      const needsSchedule = snapshot.rules.some(rule => !rule.archived && !existing.has(rule.id)
        && occursOn(rule.startDate, rule.recurrence as Recurrence, value));
      if (needsSchedule || Date.now() - lastRead.current > 60_000)
        void refresh().catch((e) => notify(e.message));
    },
    [refresh],
  );
  const navigate = useCallback((next: View, id: string | null = null) => {
    setView(next);
    setSelection(id);
    const url = new URL(location.href);
    url.searchParams.set("view", next);
    if (id) url.searchParams.set("item", id);
    else url.searchParams.delete("item");
    history.pushState(null, "", url);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(location.search);
      const next = q.get("view") as View;
      setView(views.includes(next) ? next : (initial.settings.landing as View));
      setSelection(q.get("item"));
      setDate(q.get("date") || localDateKey());
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [initial.settings.landing, setDate]);
  const openEntity = useCallback(
    (id: string) => {
      const e = base.current.entities.find((x) => x.id === id);
      if (!e) {
        notify("This item is no longer available.");
        return;
      }
      if (e.kind === "date" && e.date && e.summary) {
        navigate("journal");
        setDate(e.date);
        return;
      }
      navigate(
        e.kind === "book" || e.kind === "heading"
          ? "books"
          : e.kind === "slot"
            ? "timetable"
            : "habits",
        id,
      );
      if (e.date) setDate(e.date);
    },
    [navigate, setDate],
  );
  const mutate = useCallback(
    (action: string, payload: Record<string, any>, optimistic?: Transform) => {
      const key = Symbol();
      if (optimistic) {
        pending.current.set(key, optimistic);
        paint();
      }
      const run = async () => {
        try {
          const response = await request("/api/workspace", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, payload, compact: true }),
          });
          if (response.changes) {
            base.current = applyChange(base.current, response.changes);
          } else {
            // The save succeeded even if reading back the changes failed.
            if (optimistic) base.current = optimistic(base.current);
            void refresh().catch(() => notify("Saved. Refresh to see the latest changes."));
          }
          return response.result ?? response;
        } catch (e) {
          notify(e instanceof Error ? e.message : "Could not save.");
          throw e;
        } finally {
          pending.current.delete(key);
          paint();
        }
      };
      const work = queue.current.then(run, run);
      queue.current = work.catch(() => {});
      return work;
    },
    [refresh, paint],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const prefs = data.settings;
  useEffect(() => {
    const root = document.documentElement;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      root.dataset.theme =
        prefs.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : prefs.theme;
      root.dataset.font = prefs.font;
      root.dataset.density = prefs.density;
      root.dataset.motion = prefs.motion;
      const colors = accentColors(prefs.accent, root.dataset.theme);
      root.style.setProperty("--accent", colors.accent);
      root.style.setProperty("--on-accent", colors.onAccent);
      root.style.fontSize = prefs.fontScale + "%";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [prefs]);
  return (
    <Workspace.Provider
      value={{
        data,
        date,
        setDate,
        view,
        selection,
        navigate,
        openEntity,
        mutate,
        refresh,
        local,
        email,
        notify,
      }}
    >
      <MotionConfig
        reducedMotion={prefs.motion === "full" ? "user" : "always"}
        transition={
          prefs.motion === "none"
            ? { duration: 0 }
            : prefs.motion === "reduced"
              ? { duration: 0.08 }
              : undefined
        }
      >
        {children}
      </MotionConfig>
      {notice && (
        <div className="app-toast" role="status">
          {notice}
          <button
            className="icon-button"
            aria-label="Dismiss message"
            onClick={() => notify("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Workspace.Provider>
  );
}
