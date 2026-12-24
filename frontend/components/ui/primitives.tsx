import type { InputHTMLAttributes, ReactNode } from "react";
import { AlertIcon } from "@/components/icons";

export function PageHeader({
  title,
  description,
  actions,
  badge,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-3 font-mono text-2xl font-semibold tracking-tight">
          {title}
          {badge}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function StatCard({
  label,
  value,
  tone = "default",
  hint,
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "accent" | "muted" | "warning";
  hint?: string;
}) {
  const dot = {
    default: "bg-info",
    accent: "bg-accent",
    muted: "bg-border-strong",
    warning: "bg-warning",
  }[tone];
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
        {label}
      </div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function TextField({
  label,
  hint,
  icon,
  className = "",
  hideLabel = false,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  icon?: ReactNode;
  hideLabel?: boolean;
  id: string;
}) {
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "mb-1.5 block text-xs font-medium text-muted-foreground"}
      >
        {label}
      </label>
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
            {icon}
          </span>
        )}
        <input
          id={id}
          className={`h-10 w-full rounded-md border border-border bg-background text-base text-foreground placeholder:text-muted-foreground/70 transition-colors hover:border-border-strong focus:border-accent focus:outline-none sm:text-sm ${
            icon ? "pl-9" : "pl-3"
          } pr-3`}
          {...props}
        />
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const stateStyles: Record<string, { dot: string; text: string; label: string }> = {
  running: { dot: "bg-accent shadow-[0_0_8px_var(--accent)]", text: "text-accent", label: "Running" },
  restarting: { dot: "bg-warning", text: "text-warning", label: "Restarting" },
  paused: { dot: "bg-warning", text: "text-warning", label: "Paused" },
  created: { dot: "bg-info", text: "text-info", label: "Created" },
  exited: { dot: "bg-border-strong", text: "text-muted-foreground", label: "Exited" },
  dead: { dot: "bg-destructive", text: "text-destructive", label: "Dead" },
};

/** Container state: color dot + text label (never color alone). */
export function StateBadge({ state }: { state?: string }) {
  const s = stateStyles[state ?? ""] ?? {
    dot: "bg-border-strong",
    text: "text-muted-foreground",
    label: state ? state[0].toUpperCase() + state.slice(1) : "Unknown",
  };
  return (
    <span className={`inline-flex items-center gap-2 text-sm font-medium whitespace-nowrap ${s.text}`}>
      <span className={`size-2 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function SkeletonRows({ rows = 4, cols }: { rows?: number; cols: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="border-t border-border">
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="px-4 py-3.5">
              <div className="h-4 animate-pulse rounded bg-muted" style={{ width: `${50 + ((r + c) % 3) * 20}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm sm:flex-row sm:items-center"
    >
      <span className="flex flex-1 items-start gap-2.5">
        <span className="mt-0.5 text-destructive">
          <AlertIcon />
        </span>
        {message}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="cursor-pointer self-start rounded-md border border-destructive/40 px-3 py-1.5 font-medium hover:bg-destructive/20 sm:self-auto"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 rounded-full border border-border bg-muted p-3 text-muted-foreground">{icon}</div>
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
