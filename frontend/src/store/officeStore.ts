import { create } from "zustand";
import { api } from "../api/client";
import { connectWs } from "../api/ws";
import { applySnapshot, emptyOfficeData, reduceEvent, type OfficeData } from "./reducer";

interface OfficeState extends OfficeData {
  connected: boolean;
  loadError: string | null;
  start(): void;
}

let stopWs: (() => void) | null = null;
let started = false;

export const useOfficeStore = create<OfficeState>((set, get) => ({
  ...emptyOfficeData(),
  connected: false,
  loadError: null,

  start() {
    if (started) return;
    started = true;
    void bootstrap(set, get);
  },
}));

async function bootstrap(set: (p: Partial<OfficeState>) => void, get: () => OfficeState) {
  try {
    const snap = await api.snapshot();
    set({ loadError: null, ...applySnapshot(snap) });
    stopWs?.();
    stopWs = connectWs(snap.sessionId, snap.lastSeq, {
      onEvent: (evt) => set(reduceEvent(get(), evt)),
      onResyncRequired: () => {
        started = false;
        void bootstrap(set, get);
      },
      onStatusChange: (connected) => set({ connected }),
    });
  } catch (err) {
    set({ loadError: err instanceof Error ? err.message : "could not load /snapshot" });
    setTimeout(() => {
      started = false;
      void bootstrap(set, get);
    }, 3000);
  }
}
