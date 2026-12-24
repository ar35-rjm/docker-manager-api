"use client";

import { useEffect, useMemo, useState } from "react";
import type { ContainerEvent, Severity } from "@/lib/api";
import { shortId, timeAgo } from "@/lib/format";
import { isAlert, useEvents } from "@/components/events-provider";
import { connectionUi } from "@/components/sidebar";
import { useNow } from "@/lib/use-now";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, StatCard } from "@/components/ui/primitives";
import { AlertIcon, BellIcon, BellOffIcon, CheckIcon, PlayIcon, SquareIcon, TrashIcon, PlusIcon, RefreshIcon } from "@/components/icons";

type Filter = "alerts" | "all";

const severityUi: Record<Severity, { label: string; text: string; ring: string; bg: string }> = {
  CRITICAL: { label: "Critical", text: "text-destructive", ring: "ring-destructive/40", bg: "bg-destructive/10" },
  WARNING: { label: "Warning", text: "text-warning", ring: "ring-warning/40", bg: "bg-warning/10" },
  INFO: { label: "Info", text: "text-muted-foreground", ring: "ring-border", bg: "bg-muted" },
};

function EventIcon({ event }: { event: ContainerEvent }) {
  if (event.severity !== "INFO") return <AlertIcon />;
  switch (event.action) {
    case "start":
    case "unpause":
      return <PlayIcon className="text-accent" />;
    case "die":
    case "pause":
      return <SquareIcon />;
    case "destroy":
      return <TrashIcon />;
    case "create":
      return <PlusIcon />;
    case "restart":
      return <RefreshIcon />;
    case "healthy":
      return <CheckIcon className="text-accent" />;
    default:
      return <BellIcon />;
  }
}

export function AlertsView() {
  const { events, lastSeen, markAllRead, unread, connection, desktop } = useEvents();
  const [filter, setFilter] = useState<Filter>("alerts");
  // Keep "new" highlights for this visit even after marking everything read.
  const [seenAtOpen] = useState(lastSeen);
  const now = useNow(); // also keeps relative times fresh

  // Opening the page counts as reading the alerts.
  useEffect(() => {
    if (unread > 0) markAllRead();
  }, [unread, markAllRead]);

  const visible = useMemo(() => (filter === "alerts" ? events.filter(isAlert) : events), [events, filter]);
  const stats = useMemo(() => {
    const dayAgo = now - 86_400_000;
    const recent = events.filter((e) => e.time >= dayAgo);
    return {
      critical: recent.filter((e) => e.severity === "CRITICAL").length,
      warning: recent.filter((e) => e.severity === "WARNING").length,
      total: recent.length,
    };
  }, [events, now]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Alerts"
        description="Live container events. Crashes, OOM kills, failing health checks and crash loops raise an alert."
        actions={<DesktopToggle {...desktop} />}
      />

      <section aria-label="Last 24 hours" className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Critical" tone="warning" value={stats.critical} hint="last 24h" />
        <StatCard label="Warnings" tone="muted" value={stats.warning} hint="last 24h" />
        <StatCard label="Events" tone="default" value={stats.total} hint="last 24h" />
      </section>

      <section className="overflow-hidden rounded-lg border border-border bg-card" aria-label="Event timeline">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
          <div role="group" aria-label="Show" className="inline-flex rounded-md border border-border bg-background p-0.5">
            {(
              [
                ["alerts", "Problems"],
                ["all", "All events"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`h-9 cursor-pointer rounded px-3 text-sm font-medium transition-colors duration-150 ${
                  filter === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className={`size-2 rounded-full ${connectionUi[connection].dot}`} aria-hidden="true" />
            {connectionUi[connection].label}
          </span>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            icon={filter === "alerts" ? <CheckIcon size={20} className="text-accent" /> : <BellIcon size={20} />}
            title={filter === "alerts" ? "All clear" : "No events yet"}
          >
            {filter === "alerts"
              ? "No container has failed since the API started. You'll be alerted here as soon as one does."
              : "Start, stop or create a container and it will show up here instantly."}
          </EmptyState>
        ) : (
          <ol className="divide-y divide-border" aria-live="polite" aria-relevant="additions">
            {visible.map((e) => {
              const s = severityUi[e.severity];
              const isNew = isAlert(e) && e.time > seenAtOpen;
              return (
                <li key={e.id} className={`animate-fade-up flex items-start gap-3 px-4 py-3 ${isNew ? "bg-destructive/5" : ""}`}>
                  <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-md ring-1 ${s.ring} ${s.bg} ${s.text}`}>
                    <EventIcon event={e} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-mono font-medium">{e.name}</span>{" "}
                      <span className={e.severity === "INFO" ? "text-muted-foreground" : s.text}>{e.message}</span>
                    </p>
                    <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                      {shortId(e.containerId)} · {e.image}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {e.severity !== "INFO" && (
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${s.bg} ${s.text}`}>
                        {s.label}
                      </span>
                    )}
                    <time
                      dateTime={new Date(e.time).toISOString()}
                      title={new Date(e.time).toLocaleString()}
                      className="text-xs whitespace-nowrap text-muted-foreground"
                    >
                      {isNew && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-destructive align-middle" aria-label="new" />}
                      {timeAgo(e.time / 1000)}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <p className="mt-3 text-xs text-muted-foreground">
        The API keeps the last 200 events in memory; history resets when the backend restarts.
      </p>
    </div>
  );
}

function DesktopToggle({
  permission,
  enabled,
  enable,
  disable,
}: {
  permission: NotificationPermission | "unsupported";
  enabled: boolean;
  enable: () => Promise<void>;
  disable: () => void;
}) {
  if (permission === "unsupported") {
    return <p className="text-xs text-muted-foreground">Desktop notifications aren’t supported in this browser.</p>;
  }
  if (permission === "denied") {
    return (
      <p className="max-w-64 text-xs text-muted-foreground">
        Desktop notifications are blocked. Allow them for this site in your browser settings.
      </p>
    );
  }
  return enabled ? (
    <Button icon={<BellOffIcon />} onClick={disable}>
      Turn off desktop alerts
    </Button>
  ) : (
    <Button variant="primary" icon={<BellIcon />} onClick={() => void enable()}>
      Enable desktop alerts
    </Button>
  );
}
