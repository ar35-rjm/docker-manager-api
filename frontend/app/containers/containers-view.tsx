"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type Container } from "@/lib/api";
import { containerName, formatPorts, imageTags, omit, shortId, timeAgo } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  StatCard,
  StateBadge,
  TextField,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { CreateContainerDialog } from "@/components/create-container-dialog";
import { useEvents } from "@/components/events-provider";
import { connectionUi } from "@/components/sidebar";
import { BoxIcon, PlayIcon, PlusIcon, RefreshIcon, SearchIcon, SquareIcon, TrashIcon } from "@/components/icons";

type Scope = "all" | "running";

export function ContainersView() {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<Record<string, string>>({}); // id → action
  const [toRemove, setToRemove] = useState<Container | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { connection, subscribe } = useEvents();
  const live = connection === "live";

  // Always fetch all containers; the scope toggle filters client-side so the
  // KPI strip stays accurate. With the event stream up, changes arrive live
  // and polling is only a slow safety net.
  const containers = useResource(() => api.listContainers(true), { pollMs: live ? 30000 : 5000 });

  // Refetch (debounced) on every container event; highlight the changed row.
  const [flash, setFlash] = useState<Record<string, number>>({});
  const refreshRef = useRef(containers.refresh);
  useEffect(() => {
    refreshRef.current = containers.refresh;
  });
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribe((event) => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void refreshRef.current(), 250);
      if (event) {
        const at = Date.now();
        setFlash((f) => ({ ...f, [event.containerId]: at }));
        setTimeout(() => setFlash((f) => (f[event.containerId] === at ? omit(f, event.containerId) : f)), 2500);
      }
    });
    return () => {
      clearTimeout(debounce);
      unsubscribe();
    };
  }, [subscribe]);
  const images = useResource(api.listImages);

  const list = useMemo(() => containers.data ?? [], [containers.data]);
  const stats = useMemo(() => {
    const running = list.filter((c) => c.State === "running").length;
    const exited = list.filter((c) => c.State === "exited" || c.State === "dead").length;
    return { total: list.length, running, exited, other: list.length - running - exited };
  }, [list]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return list
      .filter((c) => scope === "all" || c.State === "running")
      .filter(
        (c) =>
          !needle ||
          containerName(c).toLowerCase().includes(needle) ||
          c.Image.toLowerCase().includes(needle) ||
          c.Id.startsWith(needle),
      )
      .sort((a, b) => Number(b.State === "running") - Number(a.State === "running") || b.Created - a.Created);
  }, [list, scope, query]);

  const run = useCallback(
    async (c: Container, action: "start" | "stop" | "remove" | "stop-remove") => {
      const name = containerName(c);
      setBusy((b) => ({ ...b, [c.Id]: action }));
      try {
        if (action === "start") await api.startContainer(c.Id);
        if (action === "stop" || action === "stop-remove") await api.stopContainer(c.Id);
        if (action === "remove" || action === "stop-remove") await api.removeContainer(c.Id);
        const verb = { start: "started", stop: "stopped", remove: "removed", "stop-remove": "stopped and removed" }[action];
        toast.success(`${name} ${verb}`);
      } catch (e) {
        toast.error(`Could not ${action.replace("-", " & ")} ${name}: ${e instanceof Error ? e.message : e}`);
      } finally {
        setBusy((b) => omit(b, c.Id));
        void containers.refresh();
      }
    },
    [containers, toast],
  );

  const suggestions = useMemo(() => (images.data ?? []).flatMap(imageTags), [images.data]);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Containers"
        description="Start, stop and remove containers on the local Docker daemon."
        badge={
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-sans text-xs font-medium ${
              live ? "border-accent/40 text-accent" : "border-border text-muted-foreground"
            }`}
            title={connectionUi[connection].label}
          >
            <span className={`size-1.5 rounded-full ${connectionUi[connection].dot}`} aria-hidden="true" />
            {live ? "Live" : connection === "connecting" ? "Connecting" : "Polling"}
          </span>
        }
        actions={
          <>
            <Button
              onClick={() => containers.refresh()}
              loading={containers.refreshing && !containers.loading}
              icon={<RefreshIcon />}
              aria-label="Refresh containers"
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="primary" icon={<PlusIcon />} onClick={() => setCreateOpen(true)}>
              New container
            </Button>
          </>
        }
      />

      <section aria-label="Summary" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total" value={containers.loading ? "–" : stats.total} />
        <StatCard label="Running" tone="accent" value={containers.loading ? "–" : stats.running} />
        <StatCard label="Stopped" tone="muted" value={containers.loading ? "–" : stats.exited} />
        <StatCard label="Other" tone="warning" value={containers.loading ? "–" : stats.other} hint="created · paused · restarting" />
      </section>

      {containers.error && <ErrorBanner message={containers.error} onRetry={containers.refresh} />}

      <section className="overflow-hidden rounded-lg border border-border bg-card" aria-label="Containers">
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <TextField
            id="container-search"
            label="Filter containers"
            hideLabel
            type="search"
            placeholder="Filter by name, image or ID…"
            icon={<SearchIcon />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1"
          />
          <div role="group" aria-label="Show" className="inline-flex rounded-md border border-border bg-background p-0.5">
            {(["all", "running"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => setScope(s)}
                className={`h-9 cursor-pointer rounded px-3 text-sm font-medium capitalize transition-colors duration-150 ${
                  scope === s ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s === "all" ? "All" : "Running"}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Docker containers</caption>
            <thead className="text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">State</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Name</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">Image</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium lg:table-cell">Status</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium xl:table-cell">Ports</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {containers.loading && <SkeletonRows cols={6} />}
              {visible.map((c) => {
                const name = containerName(c);
                const action = busy[c.Id];
                const running = c.State === "running";
                const ports = formatPorts(c);
                return (
                  <tr
                    key={c.Id}
                    className={`border-t border-border transition-colors duration-700 hover:bg-muted/40 ${
                      flash[c.Id] ? "bg-accent/10" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <StateBadge state={c.State} />
                    </td>
                    <td className="max-w-56 px-4 py-3">
                      <div className="truncate font-medium" title={name}>{name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {shortId(c.Id)}
                        <span className="md:hidden"> · {c.Image}</span>
                      </div>
                    </td>
                    <td className="hidden max-w-64 px-4 py-3 md:table-cell">
                      <span className="block truncate font-mono text-xs text-muted-foreground" title={c.Image}>
                        {c.Image}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground lg:table-cell">
                      {c.Status}
                      <div className="text-xs text-muted-foreground/70">created {timeAgo(c.Created)}</div>
                    </td>
                    <td className="hidden px-4 py-3 xl:table-cell">
                      {ports.length ? (
                        <div className="flex flex-wrap gap-1">
                          {ports.slice(0, 3).map((p) => (
                            <span key={p} className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs">
                              {p}
                            </span>
                          ))}
                          {ports.length > 3 && <span className="text-xs text-muted-foreground">+{ports.length - 3}</span>}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/60">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {running ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<SquareIcon />}
                            loading={action === "stop"}
                            disabled={!!action}
                            onClick={() => run(c, "stop")}
                            aria-label={`Stop ${name}`}
                          >
                            <span className="hidden sm:inline">Stop</span>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<PlayIcon className="text-accent" />}
                            loading={action === "start"}
                            disabled={!!action}
                            onClick={() => run(c, "start")}
                            aria-label={`Start ${name}`}
                          >
                            <span className="hidden sm:inline">Start</span>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="hover:text-destructive"
                          icon={<TrashIcon />}
                          loading={action === "remove" || action === "stop-remove"}
                          disabled={!!action}
                          onClick={() => setToRemove(c)}
                          aria-label={`Remove ${name}`}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!containers.loading && visible.length === 0 && (
          <EmptyState icon={<BoxIcon size={20} />} title={list.length ? "No matching containers" : "No containers yet"}>
            {list.length ? (
              "Try a different filter, or show all containers."
            ) : (
              <>
                Create one from a local image with <strong className="text-foreground">New container</strong>.
              </>
            )}
          </EmptyState>
        )}
      </section>

      <Dialog
        open={!!toRemove}
        onClose={() => setToRemove(null)}
        title={`Remove ${toRemove ? containerName(toRemove) : ""}?`}
        description={
          toRemove?.State === "running" ? (
            <>
              This container is <strong className="text-accent">running</strong>. Docker won’t remove a running
              container, so it will be stopped first. This can’t be undone.
            </>
          ) : (
            "The container and its writable layer will be deleted. This can’t be undone."
          )
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setToRemove(null)}>
              Keep container
            </Button>
            <Button
              variant="danger"
              icon={<TrashIcon />}
              onClick={() => {
                if (toRemove) void run(toRemove, toRemove.State === "running" ? "stop-remove" : "remove");
                setToRemove(null);
              }}
            >
              {toRemove?.State === "running" ? "Stop & remove" : "Remove container"}
            </Button>
          </>
        }
      />

      <CreateContainerDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={containers.refresh}
        suggestions={suggestions}
      />
    </div>
  );
}
