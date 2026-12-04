import type { AgentChart, AgentDetail, AgentResearch, Call, Hypothesis, Mt5MonitorSnapshot, News, Snapshot } from "./types";
import { API_BASE as BASE } from "./config";

export class ApiError extends Error {
  constructor(public status: number, public code?: string, detail?: string) {
    super(detail || `request failed (${status})`);
  }
}

// QA: a backend thread-pool stall can accept the TCP connection and then never answer (zero
// bytes, no error) — a bare `fetch` with no timeout leaves a panel spinning "loading…" forever.
// Every GET is bounded so a hang always surfaces as a catchable, retryable error instead.
export const DEFAULT_TIMEOUT_MS = 8000;

export class TimeoutError extends Error {
  constructor(path: string) {
    super(`request timed out: ${path}`);
  }
}

async function get<T>(path: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, { signal: controller.signal });
    if (!res.ok) throw await toApiError(res);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new TimeoutError(path);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Section 5: every POST needs Idempotency-Key; repeating the same key is safe, so a dropped
// response can be retried with the same key without double-applying the command.
async function post(path: string, body: unknown = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw await toApiError(res);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new TimeoutError(path);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function postResult<T>(path: string, idempotencyKey: string = crypto.randomUUID(), timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      // Research is bodyless; contract explicitly omits Content-Type for this route.
      headers: { "Idempotency-Key": idempotencyKey },
      signal: controller.signal,
    });
    if (!res.ok) throw await toApiError(res);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new TimeoutError(path);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const problem = await res.json();
    return new ApiError(res.status, problem.code, problem.detail || problem.title);
  } catch {
    return new ApiError(res.status);
  }
}

export const api = {
  snapshot: () => get<Snapshot>("/snapshot"),
  mt5Monitor: () => get<Mt5MonitorSnapshot>("/mt5/monitor"),
  agent: (id: string) => get<AgentDetail>(`/agents/${encodeURIComponent(id)}`),
  agentChart: (id: string, symbol: string) =>
    get<AgentChart>(`/agents/${encodeURIComponent(id)}/chart?symbol=${encodeURIComponent(symbol)}`),
  research: (id: string, idempotencyKey?: string) =>
    postResult<AgentResearch>(`/agents/${encodeURIComponent(id)}/research`, idempotencyKey),
  news: (before?: string, limit = 50) =>
    get<{ items: News[]; nextBefore?: string }>(`/news?${before ? `before=${encodeURIComponent(before)}&` : ""}limit=${limit}`),
  hypotheses: (market?: string) => get<{ items: Hypothesis[] }>(`/hypotheses${market ? `?market=${encodeURIComponent(market)}` : ""}`),
  createHypothesis: (agentId: string, body: { title: string; idea: string; why: string; evidence?: { kind: "NEWS"; id: string }[] }) =>
    post(`/agents/${encodeURIComponent(agentId)}/hypotheses`, body),
  call: (id: string) => get<Call>(`/calls/${encodeURIComponent(id)}`),
  note: (ref: string) =>
    get<{ noteRef: string; frontmatter: Record<string, unknown>; markdown: string; obsidianUri: string }>(
      `/notes?ref=${encodeURIComponent(ref)}`,
    ),

  replayPlay: () => post("/replay/play"),
  replayPause: () => post("/replay/pause"),
  replayStep: (steps: number) => post("/replay/step", { steps }),
  replaySpeed: (speed: number) => post("/replay/speed", { speed }),
  replayRestart: () => post("/replay/restart"),

  // Kill switch (section 5, Phase 1 contract — the manual control for GLOBAL_PAUSE_CHANGED).
  tradingPause: (reason?: string) => post("/trading/pause", reason ? { reason } : {}),
  tradingResume: (reason?: string) => post("/trading/resume", reason ? { reason } : {}),
};
