"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellIcon, BoxIcon, LayersIcon, LogoMark } from "@/components/icons";
import { useEvents, type Connection } from "@/components/events-provider";

const nav = [
  { href: "/containers", label: "Containers", icon: BoxIcon },
  { href: "/images", label: "Images", icon: LayersIcon },
  { href: "/alerts", label: "Alerts", icon: BellIcon },
];

export const connectionUi: Record<Connection, { dot: string; label: string }> = {
  connecting: { dot: "bg-border-strong animate-pulse", label: "Connecting…" },
  live: { dot: "bg-accent shadow-[0_0_8px_var(--accent)]", label: "Live: daemon connected" },
  degraded: { dot: "bg-warning animate-pulse", label: "API up, Docker daemon unreachable" },
  offline: { dot: "bg-destructive", label: "API unreachable, retrying…" },
};

export function Sidebar() {
  const pathname = usePathname();
  const { connection, unread } = useEvents();
  const status = connectionUi[connection];

  return (
    <aside className="sticky top-0 z-30 flex shrink-0 flex-col border-b border-border bg-background/95 backdrop-blur md:h-screen md:w-60 md:border-r md:border-b-0">
      <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-5">
        <Link href="/containers" className="flex items-center gap-2.5 rounded-md">
          <span className="grid size-8 place-items-center rounded-md bg-accent/15 text-accent ring-1 ring-accent/30">
            <LogoMark size={18} />
          </span>
          <span className="font-mono text-sm font-semibold tracking-tight">docker-manager</span>
        </Link>
        {/* Compact connection dot on mobile */}
        <span className="flex items-center gap-2 text-xs text-muted-foreground md:hidden">
          <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
          <span className="sr-only">{status.label}</span>
        </span>
      </div>

      <nav aria-label="Main" className="px-2 pb-2 md:flex-1 md:px-3">
        <ul className="flex gap-1 md:flex-col">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            const badge = href === "/alerts" && unread > 0 ? unread : 0;
            return (
              <li key={href} className="flex-1 md:flex-none">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-10 items-center justify-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors duration-150 md:justify-start ${
                    active
                      ? "bg-muted text-foreground ring-1 ring-border"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  <Icon className={active ? "text-accent" : undefined} />
                  {label}
                  {badge > 0 && (
                    <span className="ml-auto min-w-5 rounded-full bg-destructive px-1.5 py-0.5 text-center font-mono text-[11px] leading-none font-semibold text-black tabular-nums">
                      {badge > 99 ? "99+" : badge}
                      <span className="sr-only"> unread alerts</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="hidden border-t border-border px-5 py-4 md:block">
        <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <span className={`size-2 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />
          {status.label}
        </div>
        <p className="mt-1 font-mono text-[11px] text-muted-foreground/70">/api/v1 → :8080</p>
      </div>
    </aside>
  );
}
