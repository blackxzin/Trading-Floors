// Mirrors docs/CONTRATO-EVENTOS.md v1. The front ignores unknown event types/fields on purpose
// (section 1), so these types are intentionally loose where the contract says "front must ignore".

export type Floor = "LAB" | "SIM_DESK" | "EXNESS_DEMO" | "SENIOR";
export type Market = "CRYPTO" | "GOLD" | "SILVER" | "FOREX" | "STOCKS" | "INDICES";
export type AgentState = "NORMAL" | "CAUTIOUS" | "REVIEW" | "PAUSED" | "CONFIDENT";
export type Activity = "WORKING" | "TALKING" | "RESTING" | "WATCHING_TV" | "AT_BOARD" | "WALKING" | "IN_ELEVATOR";
export type HypothesisStatus = "PROPOSED" | "TESTING" | "VALIDATED" | "DISCARDED";
export type Side = "BUY" | "SELL";
export type OrderStatus = "PROPOSED" | "REJECTED" | "SENT" | "PARTIALLY_FILLED" | "FILLED" | "CANCELLED" | "UNKNOWN";
export type Feed = "LIVE" | "DELAYED" | "REPLAY";

export interface Agent {
  agentId: string;
  name: string;
  /** Canonical roster role from backend; absent/unknown role must not be inferred in UI. */
  role?: "TRADER" | "SUPPORT";
  personality: string;
  specialty: Market;
  floor: Floor;
  deskId: string;
  state: AgentState;
  activity: Activity;
  strategyId?: string;
  symbol?: string;
  sessionPnl: string;
  joinedAt: string;
  noteRef: string;
  // v1.2 (section 8): true only right after a demotion when the Lab has no free desk — the agent
  // stays on fromFloor (toFloor === fromFloor) in REVIEW instead of actually moving.
  awaitingLabSeat?: boolean;
}

export interface Desk {
  deskId: string;
  floor: Floor;
  index: number;
}

export interface Replay {
  sessionId: string;
  status: "PAUSED" | "RUNNING" | "FINISHED";
  simTime: string;
  speed: number;
  startTime: string;
  endTime: string;
}

export interface News {
  newsId: string;
  headline: string;
  summary?: string;
  source: string;
  url?: string;
  publishedAt: string;
  updatedAt?: string;
  fetchedAt?: string | null;
  feed: Feed;
  markets: Market[];
}

export interface MarketPrice {
  symbol: string;
  displaySymbol?: string;
  market?: string | null;
  bid: string | null;
  ask: string | null;
  price: string | null;
  change: string | null;
  time: string | null;
  source: string;
  feed: Feed;
  freshness: "FRESH" | "STALE" | "UNAVAILABLE" | "UNVERIFIED" | "KNOWN" | string;
  ageSeconds: number | null;
}

export interface Mt5MonitorSnapshot {
  status: "CURRENT" | "STALE" | "WAITING" | "BLOCKED" | "UNAVAILABLE" | string;
  source: string;
  updatedAt: string | null;
  ageSeconds: number | null;
  currency: string | null;
  balance: string | null;
  equity: string | null;
  openPositions: number | null;
  message: string | null;
}

export interface AgentNoteMetadata {
  noteRef: string;
  title: string;
  market: Market;
  knownAt: string;
  source: string;
  agentId?: string | null;
}

export interface NewsFeedStatus {
  status?: "OK" | "DELAYED" | "UNAVAILABLE" | "NOT_CONFIGURED" | string;
  checkedAt?: string;
  pollIntervalSeconds?: number;
  sources?: { source: string; status: string; checkedAt: string }[];
}

export interface Ref {
  kind: "NEWS" | "CHART" | "ORDER" | "HYPOTHESIS" | "BACKTEST" | "NOTE" | "CALL";
  id: string;
}

/** Typed RESEARCH result from POST /agents/{id}/research; backend validates refs as NEWS or NOTE. */
export interface AgentResearch {
  title: string;
  text: string;
  refs: { kind: "NEWS" | "NOTE"; id: string }[];
}

export type PhoneKind = "DESK" | "LOUNGE";

// CONTRATO-EVENTOS.md v1.1: a call is a social action (no orders open from it directly); summary
// and lines are untrusted free text from agents, rendered text-only (Cyber, phase: calls).
// `startedAt` matches the REST GET /calls/{id} and snapshot.calls[] field name; the CALL_STARTED
// WS event instead names it `at` (see store/reducer.ts's CALL_STARTED case).
export interface Call {
  callId: string;
  fromAgentId: string;
  toAgentIds: string[];
  topic: Ref;
  fromPhone: PhoneKind;
  startedAt: string;
  endedAt?: string | null;
  summary?: string;
  lines: { agentId: string; text: string }[];
  outcomeRefs: Ref[];
}

export interface Message {
  messageId: string;
  fromAgentId: string;
  toAgentId?: string;
  text: string;
  refs: Ref[];
  time: string;
}

export interface Hypothesis {
  hypothesisId: string;
  authorAgentId: string;
  market: Market;
  title: string;
  status: HypothesisStatus;
  evidence: Ref[];
  testIds: string[];
  noteRef: string;
  updatedAt: string;
}

export interface Metrics {
  trades: number;
  netPnl: string;
  maxDrawdown: string;
  winRate: string;
}

export interface TestRun {
  testId: string;
  hypothesisId: string;
  strategyId: string;
  strategyVersion: number;
  startedAt: string;
  finishedAt?: string;
  development: Metrics;
  evaluation: Metrics;
  passed: boolean;
  noteRef: string;
}

export interface Order {
  orderId: string;
  clientOrderId: string;
  agentId: string;
  symbol: string;
  side: Side;
  volume: string;
  requestedPrice?: string;
  avgFillPrice?: string;
  status: OrderStatus;
  fees: string;
  rejection?: { code: string; message: string };
  reason: string;
  hypothesisId?: string;
  strategyId: string;
  strategyVersion: number;
  broker: string;
  createdAt: string;
  updatedAt: string;
}

export interface Allocation {
  agentId: string;
  limit: string;
  marginUsed: string;
  exposure: string;
}

export interface Account {
  currency: "USD";
  initialBalance: string;
  balance: string;
  equity: string;
  marginUsed: string;
  freeMargin: string;
  aggregateExposure: string;
  globalLimit: string;
  allocatedLimits: string;
  allocations: Allocation[];
}

export interface Round {
  roundId: string;
  index: number;
  startTime: string;
  endTime: string;
  status: "OPEN" | "CLOSED";
}

// `Criterion sem current/met` per section 8 — just the rule definition, not an agent's progress.
export interface PromotionRule {
  code: string;
  required: string;
}

export interface Rules {
  globalLimit: string;
  ladder: string[];
  maxLossPct: string;
  cautiousFactor: string;
  promotion: PromotionRule[];
}

export interface Portfolio {
  agentId: string;
  virtualBalance: string;
  realizedPnl: string;
  unrealizedPnl: string;
  fees: string;
  marginUsed: string;
  positions: { symbol: string; side: Side; volume: string; avgPrice: string; unrealizedPnl: string }[];
}

export interface Budget {
  agentId: string;
  roundId: string;
  limit: string;
  effectiveLimit: string;
  balance: string;
  nextLimit?: string | null;
  // Live backend sends null before the round's first loss is known, not just when there's none.
  maxLoss: string | null;
  lossUsed: string;
  marginUsed: string;
  approvedStreak: number;
}

export type ReasonCode =
  | "ROUND_LOSS"
  | "ROUND_APPROVED"
  | "RULE_VIOLATION"
  | "MAX_LOSS"
  | "DEMOTION"
  | "PROMOTION"
  | "REVIEW_DONE"
  | "STREAK"
  | "MANUAL_PAUSE"
  | "MANUAL_RESUME"
  | "LIVE_BUDGET_CONFIG";

export interface BudgetHistoryEntry {
  time: string;
  roundId: string;
  previousLimit: string;
  limit: string;
  reasonCode: ReasonCode;
  reason: string;
  causeEventId?: string;
}

export interface StateHistoryEntry {
  time: string;
  from: AgentState;
  to: AgentState;
  reasonCode: ReasonCode;
  reason: string;
  causeEventId?: string;
}

export interface Criterion {
  code: string;
  label: string;
  required: string;
  current: string;
  met: boolean;
}

export interface BrokerStatus {
  broker: "SIMULATOR" | "EXNESS_DEMO" | "BINANCE_TESTNET";
  connected: boolean;
  accountMode: "DEMO" | "REAL" | "UNKNOWN";
  stateCertain: boolean;
  acceptingOrders: boolean;
  message?: string;
}

export interface Snapshot {
  sessionId: string;
  lastSeq: number;
  replay: Replay;
  // Section 5 only names the field, not its shape; the backend sends a bare boolean. Normalized
  // to {paused, reason?} in the store, matching the GLOBAL_PAUSE_CHANGED event's shape (section 3).
  globalPause: boolean;
  // Section 10 (Phase 3 live mode): absent on older/replay-only backends, so both are optional —
  // `mode` is the real badge source (a dead bridge is still LIVE, just "bridge down"); `haltReason`
  // is why the backend itself is refusing to lift the global pause (stays set across /trading/resume
  // while the cause lasts).
  mode?: "REPLAY" | "LIVE";
  haltReason?: string | null;
  account: Account;
  marketPrices?: MarketPrice[];
  newsFeed?: NewsFeedStatus;
  notes?: AgentNoteMetadata[];
  round: Round;
  rules: Rules;
  brokers: BrokerStatus[];
  desks: Desk[];
  agents: Agent[];
  portfolios: Portfolio[];
  budgets: Budget[];
  hypotheses: Hypothesis[];
  news: News[];
  messages: Message[];
  calls: Call[];
  tournament?: TournamentSummary;
}

export interface TournamentSummary {
  mode: string;
  status: string;
  targetParticipants: number;
  participantCount: number;
  winnerAgentId?: string | null;
}

export interface ChartBar {
  symbol?: string;
  market?: string;
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume?: string;
  feed?: Feed;
}

// The contract names this `fills` with {fillId, price, volume, fee, time}, but the running
// backend's GET /agents/{id}/chart actually returns full Order objects here (orderId,
// avgFillPrice, fees, ...) — QA (Phase 1). Kept loose on purpose; src/panels/PcPanel.tsx's
// normalizeFill() reads whichever field name is actually present instead of trusting the shape.
export type RawFill = Record<string, unknown>;

export interface AgentChart {
  marketPrice?: MarketPrice | null;
  bars: ChartBar[];
  fills: RawFill[];
}

export interface AgentDetail {
  agent: Agent;
  // Backend omits trading state for SUPPORT roster members.
  portfolio: Portfolio | null;
  budget: Budget | null;
  budgetHistory: BudgetHistoryEntry[];
  stateHistory: StateHistoryEntry[];
  criteria: Criterion[];
  orders: Order[];
  lastDecision: string | null;
  tests: TestRun[];
}

// Section 3: WebSocket envelope. `data` shape depends on `type`; the front switches on known
// types only and ignores unknown ones (section 1) instead of failing.
export interface WsEnvelope {
  seq?: number; // absent only for RESYNC_REQUIRED
  eventId?: string;
  type: string;
  v?: number;
  sessionId?: string;
  simTime?: string;
  recordedAt?: string;
  agentId?: string | null;
  correlationId?: string | null;
  causationId?: string | null;
  data?: Record<string, unknown>;
}
