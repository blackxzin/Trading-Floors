import type {
  Account,
  Agent,
  Budget,
  BrokerStatus,
  Call,
  Desk,
  Hypothesis,
  Message,
  MarketPrice,
  NewsFeedStatus,
  AgentNoteMetadata,
  News,
  Portfolio,
  ReasonCode,
  Replay,
  Round,
  Rules,
  Snapshot,
  TournamentSummary,
  WsEnvelope,
} from "../api/types";

export interface BudgetChangeCause {
  previousLimit: string;
  reasonCode: ReasonCode;
  reason: string;
  causeEventId?: string;
}

export interface OfficeData {
  sessionId: string | null;
  replay: Replay | null;
  globalPause: { paused: boolean; reason?: string } | null;
  // Section 10: the real live/replay badge source (absent on older/replay-only backends → REPLAY).
  mode: "REPLAY" | "LIVE";
  tournament: TournamentSummary | null;
  // Why the backend itself refuses to lift the pause; stays set across /trading/resume while the
  // cause lasts. No dedicated event documented yet, so it only moves on a new snapshot/resync.
  haltReason: string | null;
  account: Account | null;
  marketPrices: Record<string, MarketPrice>;
  newsFeed: NewsFeedStatus | null;
  notes: Record<string, AgentNoteMetadata>;
  round: Round | null;
  rules: Rules | null;
  portfolios: Record<string, Portfolio>;
  brokers: BrokerStatus[];
  desks: Desk[];
  agents: Record<string, Agent>;
  budgets: Record<string, Budget>;
  // Phase 2 (front2): WalletPanel needs "why did this limit change" without an extra per-agent
  // fetch — BUDGET_CHANGED already carries it on the wire, just not kept before this.
  lastBudgetChange: Record<string, BudgetChangeCause>;
  hypotheses: Record<string, Hypothesis>;
  news: News[];
  messages: Message[];
  calls: Record<string, Call>;
}

export const MAX_FEED = 50; // matches the snapshot's own "últimas 50" for news/messages (section 5)

export function emptyOfficeData(): OfficeData {
  return {
    sessionId: null,
    replay: null,
    globalPause: null,
    mode: "REPLAY",
    tournament: null,
    haltReason: null,
    account: null,
    marketPrices: {},
    newsFeed: null,
    notes: {},
    round: null,
    rules: null,
    portfolios: {},
    brokers: [],
    desks: [],
    agents: {},
    budgets: {},
    lastBudgetChange: {},
    hypotheses: {},
    news: [],
    messages: [],
    calls: {},
  };
}

export function applySnapshot(snap: Snapshot): OfficeData {
  return {
    sessionId: snap.sessionId,
    replay: snap.replay,
    globalPause: { paused: snap.globalPause },
    mode: snap.mode ?? "REPLAY",
    tournament: snap.tournament ?? null,
    haltReason: snap.haltReason ?? null,
    account: snap.account,
    marketPrices: byId(snap.marketPrices ?? [], (price) => price.symbol),
    newsFeed: snap.newsFeed ?? null,
    notes: byId(snap.notes ?? [], (note) => note.noteRef),
    round: snap.round,
    rules: snap.rules,
    portfolios: byId(snap.portfolios, (p) => p.agentId),
    brokers: snap.brokers,
    desks: snap.desks,
    agents: byId(snap.agents, (a) => a.agentId),
    budgets: byId(snap.budgets, (b) => b.agentId),
    lastBudgetChange: {},
    hypotheses: byId(snap.hypotheses, (h) => h.hypothesisId),
    news: snap.news.slice(0, MAX_FEED),
    messages: snap.messages.slice(0, MAX_FEED),
    calls: byId(snap.calls, (c) => c.callId),
  };
}

function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function byId<T>(items: T[], key: (item: T) => string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) out[key(item)] = item;
  return out;
}

// Section 3: switches on known event types only; an unknown type falls through and is ignored,
// per section 1's "o front deve ignorar tipos de evento e campos desconhecidos". Pure: returns a
// new OfficeData, never mutates `state`, so the same event applied twice (at-least-once delivery,
// or a duplicated promotion/rookie) never duplicates an agent — agents/budgets/hypotheses are
// keyed maps, so a repeat just overwrites the same key.
export function reduceEvent(state: OfficeData, evt: WsEnvelope): OfficeData {
  const data = evt.data ?? {};
  switch (evt.type) {
    case "SESSION_CHANGED":
    case "CLOCK_TICK":
      return data.replay ? { ...state, replay: data.replay as Replay } : state;
    case "LIVE_CONFIGURATION_APPLIED":
      return data.rules ? { ...state, rules: data.rules as Rules } : state;
    case "NEWS_RECEIVED":
      if (!data.news) return state;
      {
        const news = data.news as News;
        return { ...state, news: [news, ...state.news.filter((item) => item.newsId !== news.newsId)].slice(0, MAX_FEED) };
      }
    case "NEWS_FEED_STATUS_CHANGED":
      return { ...state, newsFeed: data as unknown as NewsFeedStatus };
    case "MESSAGE_POSTED": {
      if (!data.message) return state;
      const message = data.message as Message;
      if (state.messages.some((item) => item.messageId === message.messageId)) return state;
      return { ...state, messages: [message, ...state.messages].slice(0, MAX_FEED) };
    }
    case "HYPOTHESIS_CREATED":
    case "HYPOTHESIS_UPDATED": {
      if (!data.hypothesis) return state;
      const h = data.hypothesis as Hypothesis;
      return { ...state, hypotheses: { ...state.hypotheses, [h.hypothesisId]: h } };
    }
    case "PORTFOLIO_CHANGED": {
      const portfolio = data.portfolio as Portfolio | undefined;
      return {
        ...state,
        ...(data.account ? { account: data.account as Account } : {}),
        ...(portfolio ? { portfolios: { ...state.portfolios, [portfolio.agentId]: portfolio } } : {}),
      };
    }
    case "PRICE_QUOTE": {
      const quote = data as unknown as MarketPrice;
      if (!quote.symbol) return state;
      return { ...state, marketPrices: { ...state.marketPrices, [quote.symbol]: quote } };
    }
    case "PRICE_BAR": {
      const bar = data as unknown as { symbol?: string; market?: string; time?: string; close?: string; feed?: MarketPrice["feed"] };
      if (!bar.symbol || !bar.close || !bar.time) return state;
      const prior = state.marketPrices[bar.symbol];
      const previousPrice = prior?.price == null ? null : Number(prior.price);
      const currentPrice = Number(bar.close);
      const change = previousPrice != null && Number.isFinite(previousPrice) && Number.isFinite(currentPrice)
        ? String(currentPrice - previousPrice)
        : prior?.change ?? null;
      const replay = bar.feed === "REPLAY";
      const quote: MarketPrice = {
        symbol: bar.symbol,
        displaySymbol: prior?.displaySymbol ?? bar.symbol,
        market: bar.market ?? prior?.market ?? null,
        bid: null,
        ask: null,
        price: bar.close,
        change,
        time: bar.time,
        source: prior?.source ?? (replay ? "fixtures/v1" : "backend bar"),
        feed: bar.feed ?? prior?.feed ?? "DELAYED",
        freshness: replay ? "KNOWN" : "DELAYED",
        ageSeconds: null,
      };
      return { ...state, marketPrices: { ...state.marketPrices, [bar.symbol]: quote } };
    }
    case "NOTE_CREATED": {
      const note = data as unknown as AgentNoteMetadata;
      if (!note.noteRef || !note.title || !note.market || !note.knownAt || !note.source) return state;
      return { ...state, notes: { ...state.notes, [note.noteRef]: { ...note, agentId: evt.agentId } } };
    }
    case "BUDGET_CHANGED": {
      if (!data.budget) return state;
      const b = data.budget as Budget;
      const cause: BudgetChangeCause = {
        previousLimit: data.previousLimit as string,
        reasonCode: data.reasonCode as ReasonCode,
        reason: data.reason as string,
        causeEventId: data.causeEventId as string | undefined,
      };
      return {
        ...state,
        budgets: { ...state.budgets, [b.agentId]: b },
        lastBudgetChange: { ...state.lastBudgetChange, [b.agentId]: cause },
      };
    }
    case "AGENT_STATE_CHANGED":
      return patchAgent(state, evt.agentId, { state: data.to as Agent["state"] });
    case "AGENT_ACTIVITY_CHANGED":
      return patchAgent(state, evt.agentId, { activity: data.activity as Agent["activity"] });
    case "AGENT_PROMOTED":
    case "AGENT_DEMOTED": {
      const toFloor = data.toFloor as Agent["floor"] | undefined;
      const toDeskId = (data.toDeskId ?? data.fromDeskId) as string | undefined;
      // v1.2: a demotion with no free Lab desk leaves toFloor === fromFloor and sets
      // awaitingLabSeat instead of actually moving the agent; always patch it (defaulting false)
      // so a later promotion/reassignment clears a stale true.
      const awaitingLabSeat = Boolean(data.awaitingLabSeat);
      return patchAgent(state, evt.agentId, { floor: toFloor, deskId: toDeskId, awaitingLabSeat });
    }
    case "ROUND_STARTED":
    case "ROUND_FINISHED":
      return data.round ? { ...state, round: data.round as Round } : state;
    case "ROOKIE_JOINED": {
      if (!data.agent) return state;
      const a = data.agent as Agent;
      return { ...state, agents: { ...state.agents, [a.agentId]: a } };
    }
    case "AGENT_JOINED": {
      if (!data.agent) return state;
      const agent = data.agent as Agent;
      const budget = data.budget as Budget | undefined;
      return {
        ...state,
        agents: { ...state.agents, [agent.agentId]: agent },
        budgets: budget ? { ...state.budgets, [budget.agentId]: budget } : state.budgets,
      };
    }
    case "BROKER_STATUS_CHANGED": {
      if (!data.broker) return state;
      const b = data.broker as BrokerStatus;
      return { ...state, brokers: [...state.brokers.filter((x) => x.broker !== b.broker), b] };
    }
    case "GLOBAL_PAUSE_CHANGED":
      return { ...state, globalPause: { paused: data.paused as boolean, reason: data.reason as string | undefined } };
    case "CALL_STARTED": {
      const callId = data.callId as string | undefined;
      if (!callId) return state;
      const call: Call = {
        callId,
        fromAgentId: (data.fromAgentId as string) ?? "",
        toAgentIds: safeArray<string>(data.toAgentIds),
        topic: (data.topic as Call["topic"]) ?? { kind: "NOTE", id: "" },
        fromPhone: (data.fromPhone as Call["fromPhone"]) ?? "DESK",
        startedAt: (data.at as string) ?? new Date().toISOString(),
        endedAt: null,
        lines: [],
        outcomeRefs: [],
      };
      return { ...state, calls: { ...state.calls, [callId]: call } };
    }
    case "CALL_ENDED": {
      const callId = data.callId as string | undefined;
      if (!callId) return state;
      const existing = state.calls[callId];
      const endedAt = (data.at as string) ?? new Date().toISOString();
      // Cyber: CALL_ENDED can arrive without a prior CALL_STARTED in view (resync/lost event) —
      // keep a fallback record instead of silently dropping the summary.
      const base: Call = existing ?? {
        callId,
        fromAgentId: (data.fromAgentId as string) ?? "",
        toAgentIds: safeArray<string>(data.toAgentIds),
        topic: (data.topic as Call["topic"]) ?? { kind: "NOTE", id: "" },
        fromPhone: (data.fromPhone as Call["fromPhone"]) ?? "DESK",
        startedAt: (data.startedAt as string) ?? endedAt,
        endedAt: null,
        lines: [],
        outcomeRefs: [],
      };
      return {
        ...state,
        calls: {
          ...state.calls,
          [callId]: {
            ...base,
            endedAt,
            summary: data.summary as string | undefined,
            lines: safeArray(data.lines),
            outcomeRefs: safeArray(data.outcomeRefs),
          },
        },
      };
    }
    default:
      return state; // RESYNC_REQUIRED is handled in ws.ts before reaching here
  }
}

function patchAgent(state: OfficeData, agentId: string | null | undefined, patch: Partial<Agent>): OfficeData {
  if (!agentId) return state;
  const current = state.agents[agentId];
  if (!current) return state;
  return { ...state, agents: { ...state.agents, [agentId]: { ...current, ...patch } } };
}
