import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, TimeoutError } from "../../src/api/client";

// QA: a backend thread-pool stall can accept the connection and then never answer (zero bytes,
// no error) — a bare `fetch` with no timeout left panels (PcPanel's chart) spinning "loading…"
// forever. Every request is now bounded by an AbortController, so a hang always rejects.
describe("api client timeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("rejects with TimeoutError when the request connects but never responds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      }),
    );

    const promise = api.snapshot();
    const assertion = expect(promise).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(9000);
    await assertion;
  });

  it("resolves normally when the backend answers before the timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ sessionId: "s1" }), { status: 200 }))),
    );
    await expect(api.snapshot()).resolves.toEqual({ sessionId: "s1" });
  });
});

describe("agent research API", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("POSTs without a body and returns typed research text and references", async () => {
    const response = { title: "Risk note", text: "Plain summary", refs: [{ kind: "NOTE", id: "Research-Curated.md" }] };
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(response), { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.research("agt/1")).resolves.toEqual(response);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8791/api/v1/agents/agt%2F1/research");
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Idempotency-Key")).toBeTruthy();
    expect(new Headers(init.headers).get("Content-Type")).toBeNull();
  });
});
