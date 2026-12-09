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
import { Bell, BellOff, Check, Download } from "lucide-react";
import { useWorkspace } from "@/components/workspace";
import type { InstallPromptEvent } from "@/lib/pwa";
import {
  applePlatform,
  devicePreference,
  deviceSupport,
  disableDevice,
  enableDevice,
  inApp,
  preferenceKey,
  reconcileDevice,
  type DeviceStatus,
  type DeviceSupport,
} from "./device-reminders";

type DeviceContext = {
  support: DeviceSupport | "loading";
  status: DeviceStatus;
  busy: boolean;
  issue: string;
  zone: string;
  installed: boolean;
  canInstall: boolean;
  platform: ReturnType<typeof applePlatform> | "loading";
  install: () => Promise<void>;
  update: (on: boolean) => Promise<void>;
};
const Device = createContext<DeviceContext | null>(null);
const message = (e: unknown) =>
  e instanceof Error ? e.message : "The device could not reach Dayweave.";

export function DeviceProvider({ children }: { children: ReactNode }) {
  const { email, data } = useWorkspace();
  const owner = data.entities[0]?.userId || email;
  const [support, setSupport] = useState<DeviceContext["support"]>("loading");
  const [status, setStatus] = useState<DeviceStatus>("off");
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState("");
  const [installed, setInstalled] = useState(false),
    [canInstall, setCanInstall] = useState(false);
  const [platform, setPlatform] =
      useState<DeviceContext["platform"]>("loading"),
    [zone, setZone] = useState("");
  const prompt = useRef<InstallPromptEvent | null>(null);
  const revision = useRef(0);
  const active = useRef(false);
  const lastAttempt = useRef({ zone: "", at: 0 });

  const reconcile = useCallback(
    async (force = false) => {
      if (active.current || document.visibilityState === "hidden") return;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const supported = deviceSupport();
      setSupport(supported);
      setZone(tz);
      const last = lastAttempt.current;
      if (!force && tz === last.zone && Date.now() - last.at < 15 * 60_000)
        return;
      lastAttempt.current = { zone: tz, at: Date.now() };
      const attempt = ++revision.current;
      const saved = devicePreference(owner);
      if (saved) setBusy(true);
      try {
        const next = await reconcileDevice(owner);
        if (attempt === revision.current) {
          setStatus(next);
          setIssue("");
        }
      } catch (e) {
        if (attempt === revision.current) {
          const saved = devicePreference(owner);
          setStatus(
            saved?.enabled ? "reconnect" : saved ? "disconnect" : "off",
          );
          setIssue(message(e));
        }
      } finally {
        if (attempt === revision.current) setBusy(false);
      }
    },
    [owner],
  );

  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)");
    function refreshInstall() {
      const isInstalled = inApp();
      setInstalled(isInstalled);
      setPlatform(applePlatform());
      setSupport(deviceSupport());
      prompt.current = isInstalled
        ? null
        : window.dayweaveInstallPrompt || null;
      setCanInstall(!!prompt.current);
    }
    function offer(event: Event) {
      event.preventDefault();
      prompt.current = event as InstallPromptEvent;
      window.dayweaveInstallPrompt = prompt.current;
      setCanInstall(true);
    }
    function done() {
      prompt.current = null;
      window.dayweaveInstallPrompt = undefined;
      setCanInstall(false);
      setInstalled(true);
    }
    refreshInstall();
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", done);
    standalone.addEventListener("change", refreshInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
      standalone.removeEventListener("change", refreshInstall);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    let permissions: PermissionStatus | undefined;
    const sync = () => {
      void reconcile();
    };
    const force = () => {
      void reconcile(true);
    };
    const changed = (e: StorageEvent) => {
      if (e.key === preferenceKey || e.key === null) force();
    };
    const timer = setInterval(sync, 60_000);
    force();
    // Querying permission and resyncing an existing subscription never opens a browser prompt.
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((result) => {
        if (!alive) return;
        permissions = result;
        permissions.addEventListener("change", force);
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("online", force);
    window.addEventListener("storage", changed);
    return () => {
      alive = false;
      ++revision.current;
      clearInterval(timer);
      permissions?.removeEventListener("change", force);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", force);
      window.removeEventListener("storage", changed);
    };
  }, [reconcile]);

  async function update(on: boolean) {
    if (active.current) return;
    active.current = true;
    ++revision.current;
    setBusy(true);
    setIssue("");
    try {
      if (on) await enableDevice(owner);
      else await disableDevice(owner);
      setStatus(on ? "on" : "off");
    } catch (e) {
      const saved = devicePreference(owner);
      setStatus(saved?.enabled ? "reconnect" : saved ? "disconnect" : "off");
      setIssue(message(e));
    } finally {
      setSupport(deviceSupport());
      setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
      setBusy(false);
      active.current = false;
    }
  }

  async function install() {
    const event = prompt.current;
    if (!event) return;
    prompt.current = null;
    window.dayweaveInstallPrompt = undefined;
    setCanInstall(false);
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      /* The browser menu remains available after a dismissed or expired offer. */
    }
  }

  return (
    <Device.Provider
      value={{
        support,
        status,
        busy,
        issue,
        zone,
        installed,
        canInstall,
        platform,
        install,
        update,
      }}
    >
      {children}
    </Device.Provider>
  );
}

export default function DeviceSettings() {
  const device = useContext(Device);
  if (!device) return null;
  const {
    support,
    status,
    busy,
    issue,
    zone,
    installed,
    canInstall,
    platform,
    install,
    update,
  } = device;
  const canEnable = support === "ready";
  const active = status === "on";
  const problem = {
    https: "Open Dayweave over HTTPS or localhost to enable notifications.",
    homescreen:
      "Add Dayweave to your Home Screen, then open the installed app to enable notifications. Requires iOS or iPadOS 16.4 or later.",
    unsupported:
      "This browser does not support web push. Open Dayweave in a browser with notification support.",
    denied:
      "Notifications are blocked. Allow notifications in your browser’s site settings, then return here.",
    ready: "",
    loading: "",
  }[support];
  return (
    <>
      <section className="dw-pref-panel">
        <h2>Install Dayweave</h2>
        <div className="dw-pref-row">
          <div>
            <p className="dw-pref-label">
              {installed
                ? "Installed on this device"
                : "Open Dayweave as an app"}
            </p>
            {!installed && (
              <p className="dw-pref-hint">
                {canInstall
                  ? "Launch your workspace from your Home Screen, Dock, or apps menu."
                  : platform === "ios"
                    ? "In Safari, tap Share, choose Add to Home Screen, turn on Open as Web App if shown, then tap Add."
                    : platform === "safari"
                      ? "In Safari on macOS Sonoma or later, choose File → Add to Dock, then click Add."
                      : platform === "other"
                        ? "In a browser that supports installation, choose Install app or Add to Home screen from its menu."
                        : "Checking installation options…"}
              </p>
            )}
          </div>
          {installed ? (
            <Check size={18} aria-label="Installed" />
          ) : (
            canInstall && (
              <button
                className="dw-pref-primary"
                onClick={() => void install()}
              >
                <Download size={16} />
                Install app
              </button>
            )
          )}
        </div>
      </section>
      <section className="dw-pref-panel">
        <h2>Timetable reminders</h2>
        <div className="dw-pref-row">
          <div>
            <p className="dw-pref-label">
              Notify this device 10 minutes before a block
            </p>
            <p className="dw-pref-hint">
              Receive a notification for scheduled timetable blocks, including
              recurring ones, even when Dayweave is closed. Flexible and
              completed blocks are excluded.
            </p>
            {zone && <p className="dw-pref-hint">Device time zone · {zone}</p>}
          </div>
          <div className="dw-device-actions">
            {active || status === "reconnect" || status === "disconnect" ? (
              <button
                disabled={busy}
                className="dw-pref-action"
                onClick={() => void update(false)}
              >
                <BellOff size={15} />
                {status === "disconnect"
                  ? "Retry turning off"
                  : "Turn off reminders"}
              </button>
            ) : null}
            {!active && status !== "disconnect" && (
              <button
                disabled={busy || !canEnable}
                className="dw-pref-primary"
                onClick={() => void update(true)}
              >
                <Bell size={15} />
                {status === "reconnect"
                  ? "Reconnect reminders"
                  : "Enable reminders"}
              </button>
            )}
          </div>
        </div>
        <p role="status" className="dw-device-status">
          {busy
            ? "Updating device…"
            : active
              ? "Reminders are on for this device."
              : issue ||
                problem ||
                (support === "loading"
                  ? "Checking this device…"
                  : "Reminders are off for this device.")}
        </p>
      </section>
    </>
  );
}
