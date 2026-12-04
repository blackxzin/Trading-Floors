import { describe, expect, it } from "vitest";
import { applySnapshot, emptyOfficeData, reduceEvent } from "../../src/store/reducer";
import type { Agent, Snapshot, WsEnvelope } from "../../src/api/types";

function agent(overrides: Partial<Agent> = {}): Agent {
  return {
    agentId: "agt_crypto",
    name: "Bia",
    personality: "curiosa",
    specialty: "CRYPTO",
    floor: "LAB",
    deskId: "desk_lab_1",
    state: "NORMAL",
    activity: "WORKING",
    sessionPnl: "0.00",
    joinedAt: "2026-01-05T13:00:00Z",
    noteRef: "Agentes/x.md",
    ...overrides,
  };
}

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    sessionId: "ses_1",
    lastSeq: 0,
    replay: { sessionId: "ses_1", status: "PAUSED", simTime: "t", speed: 1, startTime: "t", endTime: "t" },
    globalPause: false,
    account: {
      currency: "USD",
      initialBalance: "1800.00",
      balance: "1800.00",
      equity: "1800.00",
      marginUsed: "0",
      freeMargin: "1800.00",
      aggregateExposure: "0",
      globalLimit: "0",
      allocatedLimits: "0",
      allocations: [],
    },
    round: { roundId: "round_1", index: 1, startTime: "t", endTime: "t", status: "OPEN" },
    rules: { globalLimit: "300.00", ladder: ["25.00", "35.00", "50.00"], maxLossPct: "0.30", cautiousFactor: "0.50", promotion: [] },
    brokers: [],
    desks: [],
    agents: [agent()],
    portfolios: [],
    budgets: [],
    hypotheses: [],
    news: [],
    messages: [],
    calls: [],
    ...overrides,
  };
}

describe("applySnapshot", () => {
  it("normalizes the backend's bare boolean globalPause into {paused}", () => {
    expect(applySnapshot(snapshot({ globalPause: true })).globalPause).toEqual({ paused: true });
    expect(applySnapshot(snapshot({ globalPause: false })).globalPause).toEqual({ paused: false });
  });

  it("indexes agents/budgets/hypotheses by id", () => {
    const data = applySnapshot(snapshot());
    expect(data.agents["agt_crypto"]?.name).toBe("Bia");
  });

  it("defaults to REPLAY mode and null haltReason on an older backend that omits them", () => {
    const data = applySnapshot(snapshot());
    expect(data.mode).toBe("REPLAY");
    expect(data.haltReason).toBeNull();
  });

  it("section 10: carries live mode and the backend's haltReason through", () => {
    const data = applySnapshot(snapshot({ mode: "LIVE", haltReason: "day loss limit reached" }));
    expect(data.mode).toBe("LIVE");
    expect(data.haltReason).toBe("day loss limit reached");
  });

  it("carries the backend tournament roster count and target", () => {
    const data = applySnapshot(snapshot({ tournament: {
      mode: "REPLAY", status: "ROSTER_READY", targetParticipants: 12, participantCount: 12,
    } }));
    expect(data.tournament).toMatchObject({ participantCount: 12, targetParticipants: 12, status: "ROSTER_READY" });
  });
});

describe("reduceEvent", () => {
  it("ignores unknown event types and missing data (section 1: front must ignore unknowns)", () => {
    const state = applySnapshot(snapshot());
    const evt: WsEnvelope = { type: "SOME_FUTURE_EVENT", data: { whatever: 1 } };
    expect(reduceEvent(state, evt)).toBe(state); // same reference: a true no-op
  });

  it("AGENT_PROMOTED updates floor/deskId without creating a duplicate agent", () => {
    const state = applySnapshot(snapshot());
    const promoted = reduceEvent(state, {
      type: "AGENT_PROMOTED",
      agentId: "agt_crypto",
      data: { toFloor: "SIM_DESK", toDeskId: "desk_sim_desk_1" },
    });
    expect(Object.keys(promoted.agents)).toEqual(["agt_crypto"]);
    expect(promoted.agents["agt_crypto"].floor).toBe("SIM_DESK");
    expect(promoted.agents["agt_crypto"].deskId).toBe("desk_sim_desk_1");
  });

  it("ROOKIE_JOINED applied twice (duplicated delivery) does not duplicate the rookie", () => {
    const state = applySnapshot(snapshot());
    const rookieEvt: WsEnvelope = {
      type: "ROOKIE_JOINED",
      data: { agent: agent({ agentId: "agt_rookie_1", name: "Caio" }), promotionId: "promo_1" },
    };
    const once = reduceEvent(state, rookieEvt);
    const twice = reduceEvent(once, rookieEvt);
    expect(Object.keys(twice.agents).sort()).toEqual(["agt_crypto", "agt_rookie_1"]);
    expect(twice.agents["agt_rookie_1"].name).toBe("Caio");
  });

  it("AGENT_ACTIVITY_CHANGED for an unknown agentId is a no-op, not a crash", () => {
    const state = applySnapshot(snapshot());
    const result = reduceEvent(state, { type: "AGENT_ACTIVITY_CHANGED", agentId: "agt_ghost", data: { activity: "RESTING" } });
    expect(result).toBe(state);
  });

  it("BUDGET_CHANGED updates the budget and records the cause (reasonCode/reason/causeEventId)", () => {
    const state = applySnapshot(snapshot());
    const result = reduceEvent(state, {
      type: "BUDGET_CHANGED",
      agentId: "agt_crypto",
      data: {
        budget: {
          agentId: "agt_crypto",
          limit: "35.00",
          effectiveLimit: "35.00",
          balance: "35.00",
          maxLoss: null,
          lossUsed: "0",
          marginUsed: "0",
          approvedStreak: 1,
        },
        previousLimit: "25.00",
        reasonCode: "ROUND_APPROVED",
        reason: "approved round with no rule violations",
        causeEventId: "evt_round_1",
      },
    });
    expect(result.budgets["agt_crypto"].limit).toBe("35.00");
    expect(result.lastBudgetChange["agt_crypto"]).toEqual({
      previousLimit: "25.00",
      reasonCode: "ROUND_APPROVED",
      reason: "approved round with no rule violations",
      causeEventId: "evt_round_1",
    });
  });

  it("HYPOTHESIS_CREATED then HYPOTHESIS_UPDATED upserts the same entry, not two", () => {
    let state = applySnapshot(snapshot());
    state = reduceEvent(state, {
      type: "HYPOTHESIS_CREATED",
      data: { hypothesis: { hypothesisId: "hyp_1", authorAgentId: "agt_crypto", market: "CRYPTO", title: "t", status: "PROPOSED", evidence: [], testIds: [], noteRef: "n", updatedAt: "1" } },
    });
    state = reduceEvent(state, {
      type: "HYPOTHESIS_UPDATED",
      data: { hypothesis: { hypothesisId: "hyp_1", authorAgentId: "agt_crypto", market: "CRYPTO", title: "t", status: "VALIDATED", evidence: [], testIds: [], noteRef: "n", updatedAt: "2" } },
    });
    expect(Object.keys(state.hypotheses)).toEqual(["hyp_1"]);
    expect(state.hypotheses["hyp_1"].status).toBe("VALIDATED");
  });

  it("CALL_STARTED adds an active call, CALL_ENDED patches it with the summary (not a new entry)", () => {
    let state = applySnapshot(snapshot());
    state = reduceEvent(state, {
      type: "CALL_STARTED",
      data: {
        callId: "call_1",
        fromAgentId: "agt_crypto",
        toAgentIds: ["agt_gold"],
        topic: { kind: "NEWS", id: "n1" },
        fromPhone: "LOUNGE",
        at: "t1",
      },
    });
    expect(Object.keys(state.calls)).toEqual(["call_1"]);
    expect(state.calls["call_1"].endedAt).toBeNull();
    expect(state.calls["call_1"].startedAt).toBe("t1");

    state = reduceEvent(state, {
      type: "CALL_ENDED",
      data: { callId: "call_1", at: "t2", summary: "discussed the headline", lines: [{ agentId: "agt_crypto", text: "hi" }], outcomeRefs: [] },
    });
    expect(Object.keys(state.calls)).toEqual(["call_1"]);
    expect(state.calls["call_1"].endedAt).toBe("t2");
    expect(state.calls["call_1"].summary).toBe("discussed the headline");
    expect(state.calls["call_1"].fromAgentId).toBe("agt_crypto"); // original fields kept, not replaced
  });

  it("CALL_ENDED without a prior CALL_STARTED keeps a fallback record instead of dropping it", () => {
    const state = applySnapshot(snapshot());
    const result = reduceEvent(state, {
      type: "CALL_ENDED",
      data: { callId: "call_missed", at: "t", summary: "recap only" },
    });
    expect(result.calls["call_missed"].endedAt).toBe("t");
    expect(result.calls["call_missed"].summary).toBe("recap only");
    expect(result.calls["call_missed"].toAgentIds).toEqual([]);
  });

  it("ROUND_STARTED/ROUND_FINISHED update the live round", () => {
    let state = applySnapshot(snapshot());
    state = reduceEvent(state, {
      type: "ROUND_FINISHED",
      data: { round: { roundId: "round_2", index: 2, startTime: "t", endTime: "t", status: "OPEN" } },
    });
    expect(state.round?.roundId).toBe("round_2");
  });

  it("AGENT_DEMOTED with no free Lab desk patches awaitingLabSeat (v1.2)", () => {
    const state = applySnapshot(snapshot());
    const result = reduceEvent(state, {
      type: "AGENT_DEMOTED",
      agentId: "agt_crypto",
      data: { toFloor: "LAB", toDeskId: "desk_lab_1", awaitingLabSeat: true },
    });
    expect(result.agents["agt_crypto"].awaitingLabSeat).toBe(true);
  });

  it("AGENT_PROMOTED without awaitingLabSeat clears a stale true", () => {
    let state = applySnapshot(snapshot({ agents: [agent({ awaitingLabSeat: true })] }));
    state = reduceEvent(state, {
      type: "AGENT_PROMOTED",
      agentId: "agt_crypto",
      data: { toFloor: "SIM_DESK", toDeskId: "desk_sim_1" },
    });
    expect(state.agents["agt_crypto"].awaitingLabSeat).toBe(false);
  });

  it("NEWS_RECEIVED prepends and caps at MAX_FEED (50)", () => {
    let state = emptyOfficeData();
    for (let i = 0; i < 55; i++) {
      state = reduceEvent(state, {
        type: "NEWS_RECEIVED",
        data: { news: { newsId: `n${i}`, headline: `h${i}`, source: "s", publishedAt: "t", feed: "REPLAY", markets: [] } },
      });
    }
    expect(state.news.length).toBe(50);
    expect(state.news[0].newsId).toBe("n54"); // most recent first
  });
});
