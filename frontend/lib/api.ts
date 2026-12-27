/**
 * Typed client for the Docker Manager API (see the repository README).
 * Requests go to /api/v1/* on the same origin; next.config.ts proxies them
 * to the Spring Boot backend.
 */

// docker-java models keep the Docker Engine's PascalCase JSON names.
export interface ContainerPort {
  IP?: string;
  PrivatePort?: number;
  PublicPort?: number;
  Type?: string;
}

export interface Container {
  Id: string;
  Names?: string[];
  Image: string;
  ImageID?: string;
  Command?: string;
  Created: number; // unix seconds
  State?: string; // running | exited | created | paused | restarting | dead
  Status?: string; // human text, e.g. "Up 3 minutes"
  Ports?: ContainerPort[];
}

export interface Image {
  Id: string;
  RepoTags?: string[] | null;
  Size: number; // bytes
  Created: number; // unix seconds
  Containers?: number;
}

export interface SearchItem {
  name: string;
  description?: string;
  star_count?: number;
  is_official?: boolean;
  is_automated?: boolean;
}

export type PullState = "PULLING" | "COMPLETED" | "FAILED";

export interface PullStatus {
  repository: string;
  tag: string;
  startedAt: string;
  state: PullState;
  layersDone: number;
  layersTotal: number;
  lastMessage: string | null;
  error: string | null;
  finishedAt: string | null;
}

export type Severity = "INFO" | "WARNING" | "CRITICAL";

/** Classified container event from GET /api/v1/events (SSE) and /events/recent. */
export interface ContainerEvent {
  id: string;
  containerId: string;
  name: string;
  image: string;
  action: string; // start, die, restart, create, destroy, pause, unpause, healthy, unhealthy, crash-loop, ...
  severity: Severity;
  message: string;
  exitCode: number | null;
  time: number; // epoch ms
}

export const EVENTS_URL = "/api/v1/events";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const BASE = "/api/v1";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { cache: "no-store", ...init });
  } catch {
    throw new ApiError(0, "Cannot reach the Docker Manager API. Is the backend running?");
  }

  if (!res.ok) {
    let message = res.statusText || `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      /* non-JSON error body */
    }
    // The Next proxy answers 500 with an HTML page when the backend is down.
    if (res.status === 500 && message === "Internal Server Error") {
      message = "The API returned an error. Is the backend running on port 8080?";
    }
    throw new ApiError(res.status, message);
  }

  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const q = (params: Record<string, string | boolean>) =>
  new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)]),
  ).toString();

export const api = {
  // Containers
  listContainers: (all = true) => request<Container[]>(`/container?${q({ all })}`),
  createContainer: (imageName: string) =>
    request<void>(`/container?${q({ imageName })}`, { method: "POST" }),
  startContainer: (id: string) =>
    request<void>(`/container/${encodeURIComponent(id)}/start`, { method: "POST" }),
  stopContainer: (id: string) =>
    request<void>(`/container/${encodeURIComponent(id)}/stop`, { method: "POST" }),
  removeContainer: (id: string) =>
    request<void>(`/container/${encodeURIComponent(id)}`, { method: "POST" }),

  // Images
  listImages: () => request<Image[]>(`/images`),
  searchHub: (term: string) => request<SearchItem[]>(`/images/search?${q({ term })}`),
  pullImage: (repository: string, tag: string) =>
    request<PullStatus>(`/images/pull?${q({ repository, tag })}`, { method: "POST" }),
  pullStatus: (repository: string, tag: string) =>
    request<PullStatus>(`/images/pull-status?${q({ repository, tag })}`),
  removeImage: (id: string, force = false) =>
    request<void>(`/images/${encodeURIComponent(id)}?${q({ force })}`, { method: "DELETE" }),
  containersUsingImage: (id: string) =>
    request<Container[]>(`/images/${encodeURIComponent(id)}/containers`),

  // Events
  recentEvents: () => request<ContainerEvent[]>(`/events/recent`),
};
