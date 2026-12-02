import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectWs } from "../../src/api/ws";

// A minimal fake WebSocket: records what was opened, lets the test push messages/close events in,
// and tracks how many sockets got created (to check reconnect behavior).
class FakeSocket {
  static instances: FakeSocket[] = [];
  listeners: Record<string, ((ev: any) => void)[]> = {};
  url: string;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: any) => void) {
    (this.listeners[type] ||= []).push(fn);
  }
  close() {
    this.closed = true;
    this.emit("close", {});
  }
  emit(type: string, ev: any) {
    for (const fn of this.listeners[type] || []) fn(ev);
  }
  open() {
    this.emit("open", {});
  }
  message(data: unknown) {
    this.emit("message", { data: JSON.stringify(data) });
  }
}

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket as unknown as typeof WebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connectWs", () => {
  it("opens with the resume query (sessionId + afterSeq from the snapshot)", () => {
    connectWs("ses_1", 42, { onEvent: vi.fn(), onResyncRequired: vi.fn(), onStatusChange: vi.fn() });
    expect(FakeSocket.instances[0].url).toBe("ws://127.0.0.1:8791/ws/v1?sessionId=ses_1&afterSeq=42");
  });

  it("discards events with seq <= the last seen seq (at-least-once delivery)", () => {
    const onEvent = vi.fn();
    connectWs("ses_1", 10, { onEvent, onResyncRequired: vi.fn(), onStatusChange: vi.fn() });
    const sock = FakeSocket.instances[0];
    sock.open();
    sock.message({ seq: 10, type: "CLOCK_TICK", data: {} }); // <= afterSeq: discarded
    sock.message({ seq: 9, type: "CLOCK_TICK", data: {} }); // stale: discarded
    sock.message({ seq: 11, type: "CLOCK_TICK", data: {} }); // accepted
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0].seq).toBe(11);
  });

  it("on RESYNC_REQUIRED, calls onResyncRequired and does not forward it as a normal event", () => {
    const onEvent = vi.fn();
    const onResyncRequired = vi.fn();
    connectWs("ses_1", 0, { onEvent, onResyncRequired, onStatusChange: vi.fn() });
    const sock = FakeSocket.instances[0];
    sock.open();
    sock.message({ type: "RESYNC_REQUIRED" });
    expect(onResyncRequired).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(sock.closed).toBe(true);
  });

  it("reconnects with backoff after the socket drops, and reports status changes", () => {
    const onStatusChange = vi.fn();
    connectWs("ses_1", 0, { onEvent: vi.fn(), onResyncRequired: vi.fn(), onStatusChange });
    const first = FakeSocket.instances[0];
    first.open();
    expect(onStatusChange).toHaveBeenLastCalledWith(true);
    first.emit("close", {});
    expect(onStatusChange).toHaveBeenLastCalledWith(false);
    expect(FakeSocket.instances.length).toBe(1); // not yet, backoff pending
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.instances.length).toBe(2); // reconnected
  });

  it("error followed by close only schedules one reconnect, not two (Cyber's Phase 1 finding)", () => {
    connectWs("ses_1", 0, { onEvent: vi.fn(), onResyncRequired: vi.fn(), onStatusChange: vi.fn() });
    const first = FakeSocket.instances[0];
    first.open();
    first.emit("error", {}); // real sockets fire error before close; both used to schedule a reconnect
    first.emit("close", {});
    vi.advanceTimersByTime(5000);
    expect(FakeSocket.instances.length).toBe(2); // exactly one reconnect, not two
  });

  it("a pending reconnect does not open a new socket after stop() (dispose race)", () => {
    const stop = connectWs("ses_1", 0, { onEvent: vi.fn(), onResyncRequired: vi.fn(), onStatusChange: vi.fn() });
    const first = FakeSocket.instances[0];
    first.open();
    first.emit("close", {}); // schedules a reconnect timer
    stop(); // disposes and clears the timer before it fires
    vi.advanceTimersByTime(20000);
    expect(FakeSocket.instances.length).toBe(1);
  });

  it("stop() prevents further reconnects", () => {
    const stop = connectWs("ses_1", 0, { onEvent: vi.fn(), onResyncRequired: vi.fn(), onStatusChange: vi.fn() });
    FakeSocket.instances[0].open();
    stop();
    expect(FakeSocket.instances[0].closed).toBe(true);
    vi.advanceTimersByTime(20000);
    expect(FakeSocket.instances.length).toBe(1); // no reconnect after an intentional stop
  });
});
