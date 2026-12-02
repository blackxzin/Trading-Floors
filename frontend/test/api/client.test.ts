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
