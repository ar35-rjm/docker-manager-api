"use client";

import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type Container, type Image } from "@/lib/api";
import { containerName, formatBytes, imageTags, shortId, timeAgo } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorBanner, PageHeader, SkeletonRows, StatCard, StateBadge, TextField } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { CreateContainerDialog } from "@/components/create-container-dialog";
import { AlertIcon, LayersIcon, LinkIcon, PlayIcon, RefreshIcon, SearchIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import { PullPanel } from "./pull-panel";

const label = (img: Image) => imageTags(img)[0] ?? `<none> ${shortId(img.Id)}`;

export function ImagesView() {
  const toast = useToast();
  const images = useResource(api.listImages, { pollMs: 15000 });
  const [query, setQuery] = useState("");
  const [runImage, setRunImage] = useState<string | null>(null);
  const [usageOf, setUsageOf] = useState<Image | null>(null);
  const [toRemove, setToRemove] = useState<Image | null>(null);

  const list = useMemo(() => images.data ?? [], [images.data]);
  const stats = useMemo(
    () => ({
      count: list.length,
      size: list.reduce((n, i) => n + (i.Size ?? 0), 0),
      dangling: list.filter((i) => imageTags(i).length === 0).length,
    }),
    [list],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return list
      .filter((i) => !needle || imageTags(i).some((t) => t.toLowerCase().includes(needle)) || shortId(i.Id).startsWith(needle))
      .sort((a, b) => b.Created - a.Created);
  }, [list, query]);

  const suggestions = useMemo(() => list.flatMap(imageTags), [list]);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Images"
        description="Local images, background pulls and Docker Hub search."
        actions={
          <Button
            onClick={() => images.refresh()}
            loading={images.refreshing && !images.loading}
            icon={<RefreshIcon />}
            aria-label="Refresh images"
          >
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        }
      />

      <section aria-label="Summary" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Images" value={images.loading ? "–" : stats.count} />
        <StatCard label="Disk usage" tone="accent" value={images.loading ? "–" : formatBytes(stats.size)} />
        <StatCard label="Dangling" tone="warning" value={images.loading ? "–" : stats.dangling} hint="untagged layers" />
      </section>

      {images.error && <ErrorBanner message={images.error} onRetry={images.refresh} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section className="overflow-hidden rounded-lg border border-border bg-card" aria-label="Local images">
          <div className="border-b border-border p-3">
            <TextField
              id="image-search"
              label="Filter local images"
              hideLabel
              type="search"
              placeholder="Filter by repository, tag or ID…"
              icon={<SearchIcon />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Local Docker images</caption>
              <thead className="text-xs tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Repository : Tag</th>
                  <th scope="col" className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Size</th>
                  <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">Created</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {images.loading && <SkeletonRows cols={4} />}
                {visible.map((img) => {
                  const tags = imageTags(img);
                  const name = label(img);
                  return (
                    <tr key={img.Id} className="border-t border-border transition-colors hover:bg-muted/40">
                      <td className="max-w-0 px-4 py-3">
                        <div className="truncate font-mono text-sm font-medium" title={tags.join(", ") || "untagged"}>
                          {tags.length ? name : <span className="text-warning">&lt;none&gt;</span>}
                          {tags.length > 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">+{tags.length - 1} tags</span>}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {shortId(img.Id)}
                          <span className="sm:hidden"> · {formatBytes(img.Size)}</span>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                        {formatBytes(img.Size)}
                      </td>
                      <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground md:table-cell">{timeAgo(img.Created)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<PlayIcon className="text-accent" />}
                            disabled={!tags.length}
                            onClick={() => setRunImage(tags[0])}
                            aria-label={`Create container from ${name}`}
                          >
                            <span className="hidden xl:inline">Create</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<LinkIcon />}
                            onClick={() => setUsageOf(img)}
                            aria-label={`Show containers using ${name}`}
                          >
                            <span className="hidden xl:inline">Used by</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="hover:text-destructive"
                            icon={<TrashIcon />}
                            onClick={() => setToRemove(img)}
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
          {!images.loading && visible.length === 0 && (
            <EmptyState icon={<LayersIcon size={20} />} title={list.length ? "No matching images" : "No local images"}>
              {list.length ? "Try a different filter." : "Pull one from Docker Hub with the panel on the right."}
            </EmptyState>
          )}
        </section>

        <PullPanel onPulled={images.refresh} />
      </div>

      <UsageDialog image={usageOf} onClose={() => setUsageOf(null)} />
      <RemoveImageDialog
        image={toRemove}
        onClose={() => setToRemove(null)}
        onRemoved={(name) => {
          toast.success(`Removed ${name}`);
          void images.refresh();
        }}
      />
      <CreateContainerDialog
        open={runImage !== null}
        onClose={() => setRunImage(null)}
        initialImage={runImage ?? ""}
        suggestions={suggestions}
      />
    </div>
  );
}

function UsageDialog({ image, onClose }: { image: Image | null; onClose: () => void }) {
  const [state, setState] = useState<{ id: string; containers?: Container[]; error?: string } | null>(null);
  const imageId = image?.Id;

  useEffect(() => {
    if (!imageId) return;
    let cancelled = false;
    api
      .containersUsingImage(imageId)
      .then((containers) => !cancelled && setState({ id: imageId, containers }))
      .catch((e) => !cancelled && setState({ id: imageId, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [imageId]);

  // Ignore results that belong to a previously opened image.
  const current = state?.id === imageId ? state : null;
  const containers = current?.containers;
  return (
    <Dialog open={!!image} onClose={onClose} title={`Containers using ${image ? label(image) : ""}`}>
      {current?.error ? (
        <p role="alert" className="text-sm text-destructive">{current.error}</p>
      ) : !containers ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <SpinnerIcon /> Loading…
        </p>
      ) : containers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No containers use this image. It’s safe to remove.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {containers.map((c) => (
            <li key={c.Id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{containerName(c)}</div>
                <div className="font-mono text-xs text-muted-foreground">{shortId(c.Id)}</div>
              </div>
              <StateBadge state={c.State} />
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function RemoveImageDialog({
  image,
  onClose,
  onRemoved,
}: {
  image: Image | null;
  onClose: () => void;
  onRemoved: (name: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);

  if ((image?.Id ?? null) !== lastId) {
    setLastId(image?.Id ?? null);
    setConflict(null);
    setError(null);
  }

  async function remove(force: boolean) {
    if (!image) return;
    setBusy(true);
    setError(null);
    try {
      await api.removeImage(image.Id, force);
      onRemoved(label(image));
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(e.message);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!image}
      onClose={onClose}
      title={`Remove ${image ? label(image) : ""}?`}
      description="The image will be deleted from the local daemon. You can pull it again later."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep image
          </Button>
          {conflict ? (
            <Button variant="danger" loading={busy} icon={<TrashIcon />} onClick={() => remove(true)}>
              Force remove
            </Button>
          ) : (
            <Button variant="danger" loading={busy} icon={<TrashIcon />} onClick={() => remove(false)}>
              Remove image
            </Button>
          )}
        </>
      }
    >
      {conflict && (
        <div role="alert" className="flex gap-2.5 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <AlertIcon className="mt-0.5 shrink-0 text-warning" />
          <div>
            <p className="font-medium">This image is in use</p>
            <p className="mt-1 text-xs break-words text-muted-foreground">{conflict}</p>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}
