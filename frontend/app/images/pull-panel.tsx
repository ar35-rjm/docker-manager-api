"use client";

import { useEffect, useRef, useState } from "react";
import { api, type PullStatus, type SearchItem } from "@/lib/api";
import { omit, parseReference } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { AlertIcon, BadgeCheckIcon, CheckIcon, DownloadIcon, SearchIcon, SpinnerIcon, StarIcon, XIcon } from "@/components/icons";

const refOf = (p: { repository: string; tag: string }) => `${p.repository}:${p.tag}`;

/** Pull form + live progress for every pull started in this session. */
export function PullPanel({ onPulled }: { onPulled: () => void }) {
  const toast = useToast();
  const [reference, setReference] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [pulls, setPulls] = useState<Record<string, PullStatus>>({});
  const onPulledRef = useRef(onPulled);
  useEffect(() => {
    onPulledRef.current = onPulled;
  });

  async function startPull(ref: string) {
    const { repository, tag } = parseReference(ref);
    if (!repository) {
      setFormError("Enter an image reference, e.g. alpine:3.20");
      return false;
    }
    setFormError(null);
    try {
      const status = await api.pullImage(repository, tag);
      setPulls((p) => ({ [refOf(status)]: status, ...p }));
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setFormError(msg);
      toast.error(`Could not pull ${repository}:${tag}: ${msg}`);
      return false;
    }
  }

  // Poll every in-progress pull once a second.
  const pullsRef = useRef(pulls);
  useEffect(() => {
    pullsRef.current = pulls;
  }, [pulls]);
  const activeKey = Object.values(pulls)
    .filter((p) => p.state === "PULLING")
    .map(refOf)
    .join("|");
  useEffect(() => {
    if (!activeKey) return;
    const id = setInterval(async () => {
      const active = Object.values(pullsRef.current).filter((p) => p.state === "PULLING");
      const results = await Promise.allSettled(active.map((p) => api.pullStatus(p.repository, p.tag)));
      results.forEach((res) => {
        if (res.status !== "fulfilled") return;
        const s = res.value;
        // Skip if dismissed or already finished (overlapping ticks).
        if (pullsRef.current[refOf(s)]?.state !== "PULLING") return;
        pullsRef.current = { ...pullsRef.current, [refOf(s)]: s };
        setPulls((p) => ({ ...p, [refOf(s)]: s }));
        if (s.state === "COMPLETED") {
          toast.success(`Pulled ${refOf(s)}`);
          onPulledRef.current();
        } else if (s.state === "FAILED") {
          toast.error(`Pull failed for ${refOf(s)}: ${s.error ?? "unknown error"}`);
        }
      });
    }, 1000);
    return () => clearInterval(id);
  }, [activeKey, toast]);

  return (
    <div className="space-y-4">
      <section aria-labelledby="pull-heading" className="rounded-lg border border-border bg-card p-4">
        <h2 id="pull-heading" className="flex items-center gap-2 text-sm font-semibold">
          <DownloadIcon className="text-accent" /> Pull image
        </h2>
        <form
          className="mt-3 flex gap-2"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (await startPull(reference)) setReference("");
          }}
        >
          <TextField
            id="pull-ref"
            label="Image reference"
            hideLabel
            placeholder="alpine:3.20"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="flex-1 font-mono"
            aria-invalid={formError ? true : undefined}
            aria-describedby="pull-ref-help"
          />
          <Button type="submit" variant="primary">
            Pull
          </Button>
        </form>
        <p id="pull-ref-help" role={formError ? "alert" : undefined} className={`mt-1.5 text-xs ${formError ? "text-destructive" : "text-muted-foreground"}`}>
          {formError ?? "repository[:tag], tag defaults to latest. Pulls run in the background."}
        </p>

        {Object.keys(pulls).length > 0 && (
          <ul className="mt-4 space-y-2" aria-label="Pulls">
            {Object.values(pulls).map((p) => (
              <PullRow key={refOf(p)} pull={p} onDismiss={() => setPulls((all) => omit(all, refOf(p)))} />
            ))}
          </ul>
        )}
      </section>

      <HubSearch onPull={(name) => startPull(name)} />
    </div>
  );
}

function PullRow({ pull, onDismiss }: { pull: PullStatus; onDismiss: () => void }) {
  const pct = pull.layersTotal > 0 ? Math.round((pull.layersDone / pull.layersTotal) * 100) : null;
  const done = pull.state === "COMPLETED";
  const failed = pull.state === "FAILED";
  return (
    <li className="animate-fade-up rounded-md border border-border bg-background p-3">
      <div className="flex items-center gap-2">
        <span className={done ? "text-accent" : failed ? "text-destructive" : "text-info"}>
          {done ? <CheckIcon /> : failed ? <AlertIcon /> : <SpinnerIcon />}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-sm">{refOf(pull)}</span>
        {pull.state !== "PULLING" ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={`Dismiss ${refOf(pull)}`}
            className="-m-1 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <XIcon size={14} />
          </button>
        ) : (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {pull.layersTotal > 0 ? `${pull.layersDone}/${pull.layersTotal} layers` : "starting…"}
          </span>
        )}
      </div>
      {!done && !failed && (
        <div
          role="progressbar"
          aria-label={`Pulling ${refOf(pull)}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full bg-accent transition-[width] duration-500 ${pct === null ? "w-1/3 animate-pulse" : ""}`}
            style={pct === null ? undefined : { width: `${Math.max(pct, 4)}%` }}
          />
        </div>
      )}
      <p className={`mt-1.5 truncate text-xs ${failed ? "text-destructive" : "text-muted-foreground"}`} title={pull.error ?? pull.lastMessage ?? ""}>
        {failed ? pull.error : pull.lastMessage ?? "Waiting for the daemon…"}
      </p>
    </li>
  );
}

function HubSearch({ onPull }: { onPull: (name: string) => Promise<boolean> }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<SearchItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pulling, setPulling] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!term.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const r = await api.searchHub(term.trim());
      setResults(r.sort((a, b) => Number(!!b.is_official) - Number(!!a.is_official) || (b.star_count ?? 0) - (a.star_count ?? 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResults(null);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section aria-labelledby="hub-heading" className="rounded-lg border border-border bg-card p-4">
      <h2 id="hub-heading" className="flex items-center gap-2 text-sm font-semibold">
        <SearchIcon className="text-info" /> Search Docker Hub
      </h2>
      <form onSubmit={search} className="mt-3 flex gap-2" role="search">
        <TextField
          id="hub-term"
          label="Search term"
          hideLabel
          type="search"
          placeholder="postgres, redis, nginx…"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" loading={searching}>
          Search
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {results && (
        <div className="mt-3" aria-live="polite">
          <p className="mb-2 text-xs text-muted-foreground">
            {results.length} result{results.length === 1 ? "" : "s"}
          </p>
          <ul className="max-h-[28rem] space-y-1 overflow-y-auto pr-1">
            {results.map((r) => (
              <li key={r.name} className="group flex items-start gap-3 rounded-md p-2 transition-colors hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-mono text-sm font-medium">{r.name}</span>
                    {r.is_official && (
                      <span className="inline-flex items-center gap-1 rounded bg-info/15 px-1.5 py-0.5 text-[11px] font-medium text-info">
                        <BadgeCheckIcon size={12} /> Official
                      </span>
                    )}
                  </div>
                  {r.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{r.description}</p>}
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                    <StarIcon size={12} className="text-warning" />
                    {(r.star_count ?? 0).toLocaleString()}
                  </p>
                </div>
                <Button
                  size="sm"
                  icon={<DownloadIcon />}
                  loading={pulling === r.name}
                  onClick={async () => {
                    setPulling(r.name);
                    await onPull(`${r.name}:latest`);
                    setPulling(null);
                  }}
                  aria-label={`Pull ${r.name}:latest`}
                >
                  Pull
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
