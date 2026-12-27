"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { api, EVENTS_URL, type ContainerEvent } from "@/lib/api";
import { useLocalStorage } from "@/lib/use-local-storage";
import { useToast } from "@/components/ui/toast";

/** live: stream open and daemon reachable; degraded: stream open, daemon down. */
export type Connection = "connecting" | "live" | "degraded" | "offline";
export type NotifyPermission = NotificationPermission | "unsupported";

interface EventsContextValue {
  connection: Connection;
  events: ContainerEvent[]; // newest first
  unread: number;
  lastSeen: number;
  markAllRead: () => void;
  /** Called for every live container event, and with null after a reconnect (resync). */
  subscribe: (fn: (event: ContainerEvent | null) => void) => () => void;
  desktop: { permission: NotifyPermission; enabled: boolean; enable: () => Promise<void>; disable: () => void };
}

const EventsContext = createContext<EventsContextValue | null>(null);

export function useEvents(): EventsContextValue {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error("useEvents must be used inside <EventsProvider>");
  return ctx;
}

const MAX_EVENTS = 200;
export const isAlert = (e: ContainerEvent) => e.severity !== "INFO";

function merge(current: ContainerEvent[], incoming: ContainerEvent[]): ContainerEvent[] {
  const seen = new Set(current.map((e) => e.id));
  const fresh = incoming.filter((e) => !seen.has(e.id));
  if (!fresh.length) return current;
  return [...fresh, ...current].sort((a, b) => b.time - a.time).slice(0, MAX_EVENTS);
}

// Notification.permission has no change event; re-read it when we ask.
const permissionListeners = new Set<() => void>();
function usePermission(): NotifyPermission {
  return useSyncExternalStore(
    (cb) => {
      permissionListeners.add(cb);
      return () => permissionListeners.delete(cb);
    },
    () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission),
    () => "default",
  );
}

export function EventsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [connection, setConnection] = useState<Connection>("connecting");
  const [events, setEvents] = useState<ContainerEvent[]>([]);
  const [lastSeenRaw, setLastSeenRaw] = useLocalStorage("dm.alerts.lastSeen", "0");
  const [desktopPref, setDesktopPref] = useLocalStorage("dm.alerts.desktop", "off");
  const permission = usePermission();
  const listeners = useRef(new Set<(e: ContainerEvent | null) => void>());

  const lastSeen = Number(lastSeenRaw) || 0;
  const desktopEnabled = desktopPref === "on" && permission === "granted";

  // Latest values for the long-lived EventSource callbacks.
  const notifyRef = useRef<NotifyDeps>({ toast, desktopEnabled, openAlerts: () => router.push("/alerts") });
  useEffect(() => {
    notifyRef.current = { toast, desktopEnabled, openAlerts: () => router.push("/alerts") };
  });

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const connect = () => {
      source = new EventSource(EVENTS_URL);

      source.onopen = () => {
        // Fill any gap from while we were disconnected, then tell views to resync.
        api
          .recentEvents()
          .then((recent) => setEvents((cur) => merge(cur, recent)))
          .catch(() => {});
        listeners.current.forEach((l) => l(null));
      };

      source.addEventListener("status", (msg) => {
        const { daemon } = JSON.parse((msg as MessageEvent).data) as { daemon: boolean };
        setConnection(daemon ? "live" : "degraded");
      });

      source.addEventListener("container", (msg) => {
        const event = JSON.parse((msg as MessageEvent).data) as ContainerEvent;
        setEvents((cur) => merge(cur, [event]));
        listeners.current.forEach((l) => l(event));
        if (isAlert(event)) notify(event, notifyRef.current);
      });

      source.onerror = () => {
        setConnection("offline");
        // The browser retries on its own unless the response was fatal
        // (e.g. the Next proxy answered 500 because the API is down).
        if (source?.readyState === EventSource.CLOSED && !closed) {
          source.close();
          retry = setTimeout(connect, 5000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      source?.close();
    };
  }, []);

  const subscribe = useCallback((fn: (e: ContainerEvent | null) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const markAllRead = useCallback(() => {
    setLastSeenRaw(String(Date.now()));
  }, [setLastSeenRaw]);

  const enable = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    const result = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    permissionListeners.forEach((l) => l());
    if (result === "granted") {
      setDesktopPref("on");
      new Notification("Docker Manager", { body: "Desktop alerts are on. You'll be notified when a container fails." });
    }
  }, [setDesktopPref]);

  const disable = useCallback(() => setDesktopPref("off"), [setDesktopPref]);

  const unread = useMemo(() => events.filter((e) => isAlert(e) && e.time > lastSeen).length, [events, lastSeen]);

  const value = useMemo<EventsContextValue>(
    () => ({
      connection,
      events,
      unread,
      lastSeen,
      markAllRead,
      subscribe,
      desktop: { permission, enabled: desktopEnabled, enable, disable },
    }),
    [connection, events, unread, lastSeen, markAllRead, subscribe, permission, desktopEnabled, enable, disable],
  );

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

interface NotifyDeps {
  toast: ReturnType<typeof useToast>;
  desktopEnabled: boolean;
  openAlerts: () => void;
}

function notify(event: ContainerEvent, { toast, desktopEnabled, openAlerts }: NotifyDeps) {
  const text = `${event.name}: ${event.message}`;
  if (event.severity === "CRITICAL") toast.error(text);
  else toast.warning(text);

  // Desktop notification only when the user isn't looking at the page.
  if (desktopEnabled && document.visibilityState !== "visible") {
    const n = new Notification(`${event.severity === "CRITICAL" ? "Container failed" : "Container went down"}: ${event.name}`, {
      body: `${event.message}\n${event.image}`,
      tag: event.id,
    });
    n.onclick = () => {
      window.focus();
      openAlerts();
      n.close();
    };
  }
}
