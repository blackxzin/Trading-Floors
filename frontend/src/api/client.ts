import type { AgentChart, AgentDetail, Call, Hypothesis, News, Snapshot } from "./types";
import { API_BASE as BASE } from "./config";

export class ApiError extends Error {
  constructor(public status: number, public code?: string, detail?: string) {
    super(detail || `request failed (${status})`);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw await toApiError(res);
  return res.json() as Promise<T>;
}

// Section 5: every POST needs Idempotency-Key; repeating the same key is safe, so a dropped
// response can be retried with the same key without double-applying the command.
async function post(path: string, body: unknown = {}): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await toApiError(res);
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
  agent: (id: string) => get<AgentDetail>(`/agents/${encodeURIComponent(id)}`),
  agentChart: (id: string, symbol: string) =>
    get<AgentChart>(`/agents/${encodeURIComponent(id)}/chart?symbol=${encodeURIComponent(symbol)}`),
  news: (before?: string, limit = 50) =>
    get<{ items: News[]; nextBefore?: string }>(`/news?${before ? `before=${encodeURIComponent(before)}&` : ""}limit=${limit}`),
  hypotheses: (market?: string) => get<{ items: Hypothesis[] }>(`/hypotheses${market ? `?market=${encodeURIComponent(market)}` : ""}`),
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
};
