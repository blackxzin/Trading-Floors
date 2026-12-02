import type { WsEnvelope } from "./types";
import { WS_BASE } from "./config";

export interface WsHandlers {
  onEvent(event: WsEnvelope): void;
  onResyncRequired(): void;
  onStatusChange(connected: boolean): void;
}

// Section 2 "Conexão e retomada": open with afterSeq=lastSeq from the snapshot, discard any
// seq <= lastSeq (at-least-once delivery), reconnect with backoff on drop, and on
// {type:"RESYNC_REQUIRED"} (no seq) let the caller re-fetch GET /snapshot and reconnect fresh.
export function connectWs(sessionId: string, afterSeq: number, handlers: WsHandlers): () => void {
  let socket: WebSocket | null = null;
  let lastSeq = afterSeq;
  let closedByCaller = false;
  let retryMs = 1000;

  function open() {
    socket = new WebSocket(`${WS_BASE}?sessionId=${encodeURIComponent(sessionId)}&afterSeq=${lastSeq}`);
    socket.addEventListener("open", () => {
      retryMs = 1000;
      handlers.onStatusChange(true);
    });
    socket.addEventListener("message", (ev) => {
      let msg: WsEnvelope;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return; // not valid JSON: ignore rather than crash the session
      }
      if (msg.type === "RESYNC_REQUIRED") {
        closedByCaller = true; // the caller re-fetches /snapshot and opens a fresh connectWs()
        socket?.close();
        handlers.onResyncRequired();
        return;
      }
      if (typeof msg.seq === "number") {
        if (msg.seq <= lastSeq) return;
        lastSeq = msg.seq;
      }
      handlers.onEvent(msg);
    });
    const onDrop = () => {
      handlers.onStatusChange(false);
      if (closedByCaller) return;
      setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 15000);
    };
    socket.addEventListener("close", onDrop);
    socket.addEventListener("error", onDrop);
  }

  open();
  return () => {
    closedByCaller = true;
    socket?.close();
  };
}
