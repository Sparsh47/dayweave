"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  LayoutDashboard,
  CalendarDays,
  ListChecks,
  LibraryBig,
  Settings2,
  Search,
  Plus,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
  NotebookTabs,
  NotebookPen,
  Check,
  Menu,
  LogOut,
} from "lucide-react";
import type { View } from "@/lib/workspace-data";
import { useWorkspace } from "./workspace";
import { Button } from "./ui/button";
import {DeviceProvider} from "@/features/settings/DeviceSettings";
import {forgetSignedOutDevice, logoutEndpoint} from "@/features/settings/device-reminders";
import Journal, { type JournalHandle } from "@/features/journal/Journal";
import SidebarCalendar from "./sidebar-calendar";
import Dashboard from "./dashboard";
import CommandPalette from "./command-palette";
const pages = {
  habits: () => import("@/features/habits/Habits"),
  timetable: () => import("@/features/timetable/Timetable"),
  books: () => import("@/features/books/Books"),
  settings: () => import("@/features/settings/Settings"),
};
function loading() {
  return <div className="view-loading" role="status">Opening…</div>;
}
const Habits = dynamic(pages.habits, { loading });
const Timetable = dynamic(pages.timetable, { loading, ssr: false });
const Books = dynamic(pages.books, { loading });
const Settings = dynamic(pages.settings, { loading });
function prepareView(view: View) {
  if (view !== "home" && view !== "journal") void pages[view]().catch(() => {});
}
const nav = [
  { id: "home", name: "Overview", icon: LayoutDashboard },
  { id: "timetable", name: "Timetable", icon: CalendarDays },
  { id: "habits", name: "Habit tracker", short: "Habits", icon: ListChecks },
  { id: "journal", name: "Journal", icon: NotebookPen },
  { id: "books", name: "Book library", short: "Books", icon: LibraryBig },
  { id: "settings", name: "Settings", icon: Settings2 },
] as const;
export default function Shell() {
  return <DeviceProvider><WorkspaceShell /></DeviceProvider>;
}
function WorkspaceShell() {
  const { view, navigate, data, email, local, notify } = useWorkspace();
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false),
    [add, setAdd] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const journal = useRef<JournalHandle>(null);
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setCollapsed(localStorage.getItem("dayweave:sidebar") === "collapsed");
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
      if (e.key === "Escape") {
        setAdd(false);
        setMobile(false);
      }
    };
    const outside = (e: PointerEvent) => {
      if (!addRef.current?.contains(e.target as Node)) setAdd(false);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", outside);
    };
  }, []);
  const visit = (id: View, selection?: string) => {
    setMobile(false);
    setAdd(false);
    navigate(id, selection);
  };
  const visible = nav.filter(
    (x) =>
      x.id === "home" ||
      x.id === "settings" ||
      x.id === "journal" ||
      data.settings.modules.includes(x.id),
  );
  function sidebarLink(item: (typeof nav)[number], short = false) {
    return (
      <button
        key={item.id}
        title={item.name}
        aria-current={view === item.id ? "page" : undefined}
        className={"nav-item " + (view === item.id ? "chosen" : "")}
        onPointerEnter={() => prepareView(item.id)}
        onFocus={() => prepareView(item.id)}
        onClick={() => visit(item.id)}
      >
        <item.icon size={18} strokeWidth={1.7} />
        <span>{short && "short" in item ? item.short : item.name}</span>
      </button>
    );
  }
  async function logOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (journal.current && !(await journal.current.flush())) {
        notify("Save your journal draft before logging out.");
        setLoggingOut(false);
        visit("journal");
        return;
      }
      const owner = data.entities[0]?.userId || email;
      const endpoint = await logoutEndpoint(owner).catch(() => undefined);
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout", endpoint }),
      });
      if (!response.ok) throw new Error();
      await forgetSignedOutDevice(owner).catch(() => {});
      window.location.replace("/");
    } catch {
      setLoggingOut(false);
      notify("Could not log out. Try again.");
    }
  }
  const identity = local ? "Local owner" : email.split("@")[0];
  return (
    <div
      className={
        "app-frame " +
        (collapsed ? "compact-sidebar " : "") +
        (mobile ? "mobile-open" : "")
      }
    >
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar">
        <button
          className="brand"
          aria-label="Dayweave overview"
          onClick={() => visit("home")}
        >
          <img src="/brand/mark.svg" alt="" />
          <span>Dayweave</span>
        </button>
        <div className="sidebar-inner">
          <p className="nav-label">Workspace</p>
          <nav aria-label="Workspace">
            {visible.filter((i) => i.id !== "settings").map(item => sidebarLink(item))}
          </nav>
          <div className="side-tools">{visible.filter(i => i.id === "settings").map(item => sidebarLink(item))}</div>
          <SidebarCalendar />
        </div>
        <div className="owner">
          <span className="owner-icon">
            {local ? (
              <NotebookTabs size={18} />
            ) : (
              identity.slice(0, 1).toUpperCase()
            )}
          </span>
          <div>
            <strong>Personal workspace</strong>
            <small>{identity}</small>
          </div>
          {!local && (
            <button
              aria-label="Sign out"
              title="Sign out"
              disabled={loggingOut}
              onClick={logOut}
            >
              <LogOut size={15} />
            </button>
          )}
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="crumb">
            <button
              aria-label="Toggle sidebar"
              className="desktop-toggle icon-button"
              onClick={() => {
                localStorage.setItem(
                  "dayweave:sidebar",
                  collapsed ? "expanded" : "collapsed",
                );
                setCollapsed(!collapsed);
              }}
            >
              {collapsed ? (
                <PanelLeftOpen size={17} />
              ) : (
                <PanelLeftClose size={17} />
              )}
            </button>
            <button
              aria-label="Open navigation"
              className="mobile-toggle icon-button"
              onClick={() => setMobile(true)}
            >
              <Menu size={18} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={12} />
            <strong>{nav.find((i) => i.id === view)?.name}</strong>
          </div>
          <div className="top-actions">
            <button className="search-trigger" aria-label="Search workspace" onClick={() => setSearch(true)}>
              <Search size={15} />
              <span>Search workspace</span>
              <kbd>⌘ K</kbd>
            </button>
            <div ref={addRef} className="quick-add">
              <Button aria-expanded={add} onClick={() => setAdd(!add)}>
                <Plus size={16} />
                Quick add
                <ChevronDown size={13} />
              </Button>
              {add && (
                <div className="quick-menu" aria-label="Quick add">
                  <button onClick={() => visit("timetable", "new")}>
                    <CalendarDays size={16} />
                    Timetable block
                  </button>
                  <button onClick={() => visit("habits", "new")}>
                    <Check size={16} />
                    Habit
                  </button>
                  <button onClick={() => visit("journal")}>
                    <NotebookPen size={16} />
                    Journal entry
                  </button>
                  <button onClick={() => visit("books", "new")}>
                    <SquarePen size={16} />
                    Book
                  </button>
                </div>
              )}
            </div>
            {!local && (
              <Button type="button" variant="text" className="logout-button"
                onClick={logOut} disabled={loggingOut} aria-busy={loggingOut}>
                <LogOut size={15} aria-hidden="true" />
                Log out
              </Button>
            )}
          </div>
        </header>
        <main id="main-content" className="main-content">
          <Journal ref={journal} />
          {view === "home" ? (
            <Dashboard />
          ) : view === "habits" ? (
            <Habits />
          ) : view === "timetable" ? (
            <Timetable />
          ) : view === "books" ? (
            <Books />
          ) : view === "settings" ? (
            <Settings />
          ) : null}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {visible.map(item => sidebarLink(item, true))}
      </nav>
      <CommandPalette open={search} onOpenChange={setSearch} />
    </div>
  );
}
