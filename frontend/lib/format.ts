import type { Container, Image } from "./api";

/** Copy of a record without one key. */
export function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

export function shortId(id: string): string {
  return id.replace(/^sha256:/, "").slice(0, 12);
}

export function containerName(c: Container): string {
  return c.Names?.[0]?.replace(/^\//, "") ?? shortId(c.Id);
}

export function imageTags(img: Image): string[] {
  return (img.RepoTags ?? []).filter((t) => t !== "<none>:<none>");
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1000)), units.length - 1);
  const value = bytes / 1000 ** i;
  return `${value.toFixed(value >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(unixSeconds: number): string {
  const diff = unixSeconds - Date.now() / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, secs] of steps) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return "just now";
}

export function formatPorts(c: Container): string[] {
  const seen = new Set<string>();
  for (const p of c.Ports ?? []) {
    if (!p.PrivatePort) continue;
    const proto = p.Type && p.Type !== "tcp" ? `/${p.Type}` : "";
    seen.add(p.PublicPort ? `${p.PublicPort}→${p.PrivatePort}${proto}` : `${p.PrivatePort}${proto}`);
  }
  return [...seen];
}

/** Split "nginx:1.27" / "registry:5000/app:tag" into repository and tag. */
export function parseReference(ref: string): { repository: string; tag: string } {
  const trimmed = ref.trim();
  const lastColon = trimmed.lastIndexOf(":");
  const lastSlash = trimmed.lastIndexOf("/");
  if (lastColon > lastSlash) {
    return { repository: trimmed.slice(0, lastColon), tag: trimmed.slice(lastColon + 1) || "latest" };
  }
  return { repository: trimmed, tag: "latest" };
}
