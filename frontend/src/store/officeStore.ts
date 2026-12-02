import { create } from "zustand";
import { api } from "../api/client";
import { connectWs } from "../api/ws";
import type {
  Account,
  Agent,
  Budget,
  BrokerStatus,
  Desk,
  Hypothesis,
  Message,
  News,
  Replay,
  WsEnvelope,
} from "../api/types";

interface OfficeState {
  connected: boolean;
  loadError: string | null;
  sessionId: string | null;
  replay: Replay | null;
  globalPause: { paused: boolean; reason?: string } | null;
  account: Account | null;
  brokers: BrokerStatus[];
  desks: Desk[];
  agents: Record<string, Agent>;
  budgets: Record<string, Budget>;
  hypotheses: Record<string, Hypothesis>;
  news: News[];
  messages: Message[];
  start(): void;
}

const MAX_FEED = 50; // matches the snapshot's own "últimas 50" for news/messages (section 5)

let stopWs: (() => void) | null = null;
let started = false;

export const useOfficeStore = create<OfficeState>((set, get) => ({
  connected: false,
  loadError: null,
  sessionId: null,
  replay: null,
  globalPause: null,
  account: null,
  brokers: [],
  desks: [],
  agents: {},
  budgets: {},
  hypotheses: {},
  news: [],
  messages: [],

  start() {
    if (started) return;
    started = true;
    void bootstrap(set, get);
  },
}));

async function bootstrap(set: (p: Partial<OfficeState>) => void, get: () => OfficeState) {
  try {
    const snap = await api.snapshot();
    set({
      loadError: null,
      sessionId: snap.sessionId,
      replay: snap.replay,
      globalPause: normalizeGlobalPause(snap.globalPause),
      account: snap.account,
      brokers: snap.brokers,
      desks: snap.desks,
      agents: byId(snap.agents, (a) => a.agentId),
      budgets: byId(snap.budgets, (b) => b.agentId),
      hypotheses: byId(snap.hypotheses, (h) => h.hypothesisId),
      news: snap.news.slice(0, MAX_FEED),
      messages: snap.messages.slice(0, MAX_FEED),
    });
    stopWs?.();
    stopWs = connectWs(snap.sessionId, snap.lastSeq, {
      onEvent: (evt) => applyEvent(evt, set, get),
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

function normalizeGlobalPause(v: boolean | { paused: boolean; reason?: string }): { paused: boolean; reason?: string } {
  return typeof v === "boolean" ? { paused: v } : v;
}

function byId<T>(items: T[], key: (item: T) => string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) out[key(item)] = item;
  return out;
}

// Section 3: switches on known event types only; an unknown type falls through and is ignored,
// per section 1's "o front deve ignorar tipos de evento e campos desconhecidos".
function applyEvent(evt: WsEnvelope, set: (p: Partial<OfficeState>) => void, get: () => OfficeState) {
  const data = evt.data ?? {};
  switch (evt.type) {
    case "SESSION_CHANGED":
    case "CLOCK_TICK":
      if (data.replay) set({ replay: data.replay as Replay });
      break;
    case "NEWS_RECEIVED":
      if (data.news) set({ news: [data.news as News, ...get().news].slice(0, MAX_FEED) });
      break;
    case "MESSAGE_POSTED":
      if (data.message) set({ messages: [data.message as Message, ...get().messages].slice(0, MAX_FEED) });
      break;
    case "HYPOTHESIS_CREATED":
    case "HYPOTHESIS_UPDATED":
      if (data.hypothesis) {
        const h = data.hypothesis as Hypothesis;
        set({ hypotheses: { ...get().hypotheses, [h.hypothesisId]: h } });
      }
      break;
    case "PORTFOLIO_CHANGED":
      if (data.account) set({ account: data.account as Account });
      break;
    case "BUDGET_CHANGED":
      if (data.budget) {
        const b = data.budget as Budget;
        set({ budgets: { ...get().budgets, [b.agentId]: b } });
      }
      break;
    case "AGENT_STATE_CHANGED":
      patchAgent(evt.agentId, { state: data.to as Agent["state"] }, get, set);
      break;
    case "AGENT_ACTIVITY_CHANGED":
      patchAgent(evt.agentId, { activity: data.activity as Agent["activity"] }, get, set);
      break;
    case "AGENT_PROMOTED":
    case "AGENT_DEMOTED": {
      const toFloor = data.toFloor as Agent["floor"] | undefined;
      const toDeskId = (data.toDeskId ?? data.fromDeskId) as string | undefined;
      patchAgent(evt.agentId, { floor: toFloor, deskId: toDeskId }, get, set);
      break;
    }
    case "ROOKIE_JOINED":
      if (data.agent) {
        const a = data.agent as Agent;
        set({ agents: { ...get().agents, [a.agentId]: a } });
      }
      break;
    case "BROKER_STATUS_CHANGED":
      if (data.broker) {
        const b = data.broker as BrokerStatus;
        set({ brokers: [...get().brokers.filter((x) => x.broker !== b.broker), b] });
      }
      break;
    case "GLOBAL_PAUSE_CHANGED":
      set({ globalPause: { paused: data.paused as boolean, reason: data.reason as string | undefined } });
      break;
    default:
      break; // RESYNC_REQUIRED is handled in ws.ts before reaching here; everything else is ignored on purpose
  }
}

function patchAgent(
  agentId: string | null | undefined,
  patch: Partial<Agent>,
  get: () => OfficeState,
  set: (p: Partial<OfficeState>) => void,
) {
  if (!agentId) return;
  const current = get().agents[agentId];
  if (!current) return;
  set({ agents: { ...get().agents, [agentId]: { ...current, ...patch } } });
}
