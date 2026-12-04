import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PcPanel, lastDecisionText, normalizeFill, totalFees } from "../../src/panels/PcPanel";
import { api } from "../../src/api/client";
import type { AgentDetail } from "../../src/api/types";
import { useOfficeStore } from "../../src/store/officeStore";

vi.mock("../../src/api/client", () => ({
  api: { agent: vi.fn(), agentChart: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

function detail(overrides: Partial<AgentDetail> = {}): AgentDetail {
  return {
    agent: {
      agentId: "agt_crypto",
      name: "Bia",
      role: "TRADER",
      personality: "curiosa",
      specialty: "CRYPTO",
      floor: "LAB",
      deskId: "desk_lab_1",
      state: "NORMAL",
      activity: "WORKING",
      sessionPnl: "0.00",
      joinedAt: "t",
      noteRef: "n",
    },
    portfolio: { agentId: "agt_crypto", virtualBalance: "50", realizedPnl: "0", unrealizedPnl: "0", fees: "0", marginUsed: "0", positions: [] },
    budget: { agentId: "agt_crypto", roundId: "r1", limit: "50.00", balance: "49.99", maxLoss: "15.00", marginUsed: "0" },
    budgetHistory: [],
    stateHistory: [],
    criteria: [{ code: "MIN_TRADES", label: "trades", required: "3", current: "0", met: false }],
    orders: [],
    lastDecision: "Opened BTCUSD: approved test and uptrend",
    tests: [],
    ...overrides,
  };
}

describe("normalizeFill", () => {
  it("reads the contract's intended shape ({fillId, price, fee})", () => {
    expect(normalizeFill({ fillId: "f1", price: "42000.00", volume: "0.01", fee: "0.42", time: "t" }, 0)).toEqual({
      id: "f1",
      price: "42000.00",
      fee: "0.42",
      volume: "0.01",
    });
  });

  it("reads what the running backend actually sends for /chart fills: full Order objects (QA, Phase 1)", () => {
    const order1 = { orderId: "ord_1", avgFillPrice: "42442.58682", volume: "0.002", fees: "0.01" };
    const order2 = { orderId: "ord_2", avgFillPrice: "42500.00", volume: "0.002", fees: "0.01" };
    const n1 = normalizeFill(order1, 0);
    const n2 = normalizeFill(order2, 1);
    expect(n1).toEqual({ id: "ord_1", price: "42442.58682", fee: "0.01", volume: "0.002" });
    expect(n2).toEqual({ id: "ord_2", price: "42500.00", fee: "0.01", volume: "0.002" });
    expect(n1.id).not.toBe(n2.id); // the bug: both used to key on the never-present `fillId` and collide
  });

  it("falls back to a positional id when neither fillId nor orderId is present", () => {
    expect(normalizeFill({}, 3).id).toBe("fill_3");
  });
});

describe("totalFees", () => {
  it("sums the fee of every normalized fill", () => {
    const fills = [normalizeFill({ fillId: "f1", fee: "0.01" }, 0), normalizeFill({ fillId: "f2", fee: "0.02" }, 1)];
    expect(totalFees(fills)).toBeCloseTo(0.03);
  });
  it("sums real backend Order-shaped fills correctly (the QA bug: used to total 0.00)", () => {
    const fills = [normalizeFill({ orderId: "ord_1", fees: "0.01" }, 0), normalizeFill({ orderId: "ord_2", fees: "0.01" }, 1)];
    expect(totalFees(fills)).toBeCloseTo(0.02);
  });
  it("is 0 for no fills", () => {
    expect(totalFees([])).toBe(0);
  });
});

describe("lastDecisionText", () => {
  it("falls back to 'none yet' for null", () => {
    expect(lastDecisionText(null)).toBe("none yet");
  });
  it("passes a real decision through", () => {
    expect(lastDecisionText("Opened BTCUSD")).toBe("Opened BTCUSD");
  });
});

describe("PcPanel", () => {
  it("renders the agent's asset, session P&L, state and last decision once loaded", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail());
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("Bia")).toBeInTheDocument());
    expect(screen.getByText(/CRYPTO · session P&L/)).toBeInTheDocument();
    expect(screen.getByText(/session P&L/)).toHaveTextContent("session P&L 0.00"); // budget values are separate
    expect(screen.getByText(/normal/)).toBeInTheDocument();
    expect(screen.getByText(/approved test and uptrend/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "promotion criteria checklist" })).toHaveTextContent("pending · trades: 0 / 3");
  });

  it("shows an explicit placeholder when backend has no max-loss value yet", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail({ budget: { ...detail().budget, maxLoss: null } }));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    expect(await screen.findByText(/max loss –/)).toBeInTheDocument();
  });

  it("renders support PC without trading budget, quote, chart, orders, or P&L assumptions", async () => {
    const support = { ...detail().agent, agentId: "agt_support_crypto_1", name: "Sup0", role: "SUPPORT" as const, symbol: undefined };
    vi.mocked(api.agent).mockResolvedValue(detail({
      agent: support,
      portfolio: null,
      budget: null,
      criteria: [],
      orders: [],
    }));
    vi.mocked(api.agentChart).mockClear();

    render(<PcPanel agentId={support.agentId} onClose={vi.fn()} />);

    expect(await screen.findByText(/Support · no execution · CRYPTO · no trading budget, positions, or orders/)).toBeInTheDocument();
    expect(screen.queryByText(/session P&L/)).not.toBeInTheDocument();
    expect(screen.queryByText("budget")).not.toBeInTheDocument();
    expect(screen.queryByText("orders")).not.toBeInTheDocument();
    expect(screen.queryByText("chart")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "agent research for Sup0" })).toBeInTheDocument();
    expect(api.agentChart).not.toHaveBeenCalled();
  });

  it("opens an agent's vault note from the PC panel", async () => {
    const onOpenNote = vi.fn();
    vi.mocked(api.agent).mockResolvedValue(detail());
    render(<PcPanel agentId="agt_crypto" onOpenNote={onOpenNote} onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "open vault note" }));
    expect(onOpenNote).toHaveBeenCalledWith("n", "Vault note");
  });

  it("labels a rookie's note as research", async () => {
    const onOpenNote = vi.fn();
    const rookie = { ...detail().agent, agentId: "agt_rookie_1", personality: "novato" };
    vi.mocked(api.agent).mockResolvedValue(detail({ agent: rookie }));
    render(<PcPanel agentId="agt_rookie_1" onOpenNote={onOpenNote} onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "open rookie research" }));
    expect(onOpenNote).toHaveBeenCalledWith("n", "Rookie research");
  });

  it("shows traceable state changes and their causing event", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail({ stateHistory: [{
      time: "2026-01-05T13:00:00Z", from: "NORMAL", to: "CAUTIOUS", reasonCode: "ROUND_LOSS",
      reason: "round loss reached threshold", causeEventId: "evt_budget_1",
    }] }));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await screen.findByText(/normal → cautious · ROUND_LOSS/);
    expect(screen.getByText(/evt_budget_1/)).toBeInTheDocument();
  });

  it("loads and shows the chart's execution cost (fills/fees) when the agent has a symbol (QA gap)", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail({ agent: { ...detail().agent, symbol: "BTCUSD" } }));
    vi.mocked(api.agentChart).mockResolvedValue({
      bars: [{ time: "t", open: "1", high: "1", low: "1", close: "42000.00" }],
      fills: [{ fillId: "f1", price: "42000.00", volume: "0.01", fee: "0.42", time: "t" }],
    });
    const { container } = render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await waitFor(() => expect(api.agentChart).toHaveBeenCalledWith("agt_crypto", "BTCUSD"));
    await waitFor(() => expect(screen.getByText(/Last closed bar · BTCUSD 42000\.00/)).toBeInTheDocument());
    expect(screen.getByText(/fee 0\.42/)).toBeInTheDocument();
    expect(screen.getByText(/total fees: 0\.42/)).toBeInTheDocument();
  });

  it("labels backend fixture bars as REPLAY with source/time, never LIVE", async () => {
    useOfficeStore.setState({ mode: "REPLAY", marketPrices: {} });
    const replayQuote = {
      symbol: "BTCUSD", displaySymbol: "BTCUSD", market: "CRYPTO", bid: null, ask: null,
      price: "42000.00", change: "68.50", time: "2026-01-05T13:00:00Z", source: "fixtures/v1",
      feed: "REPLAY" as const, freshness: "KNOWN", ageSeconds: null,
    };
    vi.mocked(api.agent).mockResolvedValue(detail({ agent: { ...detail().agent, symbol: "BTCUSD" } }));
    vi.mocked(api.agentChart).mockResolvedValue({
      marketPrice: replayQuote,
      bars: [
        { symbol: "BTCUSD", time: "2026-01-05T12:55:00Z", open: "41900", high: "42000", low: "41800", close: "41950", feed: "REPLAY" },
        { symbol: "BTCUSD", time: "2026-01-05T13:00:00Z", open: "41950", high: "42100", low: "41900", close: "42000", feed: "REPLAY" },
      ],
      fills: [],
    });

    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);

    expect(await screen.findByText(/Backend chart · REPLAY · source fixtures\/v1/)).toBeInTheDocument();
    expect(screen.getByText(/current quote shown above/)).toBeInTheDocument();
    expect(screen.queryByText(/Backend chart · LIVE/)).not.toBeInTheDocument();
  });

  it("shows an alert on a load error", async () => {
    vi.mocked(api.agent).mockRejectedValue(new Error("boom"));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
  });

  it("shows a bounded agent timeout and retries instead of staying on loading", async () => {
    vi.mocked(api.agent).mockRejectedValueOnce(new Error("request timed out: /agents/agt_crypto"));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("request timed out");
    expect(screen.queryByText("loading…")).not.toBeInTheDocument();

    vi.mocked(api.agent).mockResolvedValueOnce(detail());
    await userEvent.click(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(screen.getByText("Bia")).toBeInTheDocument());
    expect(api.agent).toHaveBeenCalledTimes(2);
  });

  it("QA: a hung chart request (bounded fetch rejects) shows an error + retry instead of spinning forever", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail({ agent: { ...detail().agent, symbol: "BTCUSD" } }));
    vi.mocked(api.agentChart).mockRejectedValueOnce(new Error("request timed out: /agents/agt_crypto/chart"));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByText(/request timed out/)).toBeInTheDocument());
    expect(screen.queryByText("loading…")).not.toBeInTheDocument();

    vi.mocked(api.agentChart).mockResolvedValueOnce({
      bars: [{ time: "t", open: "1", high: "1", low: "1", close: "42000.00" }],
      fills: [],
    });
    await userEvent.click(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(api.agentChart).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText(/Last closed bar · BTCUSD 42000\.00/)).toBeInTheDocument());
  });

  it("is a labeled, focused dialog that closes on Escape and restores focus to the opener", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail());
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<PcPanel agentId="agt_crypto" onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: "agent PC" });
    await waitFor(() => expect(dialog).toHaveFocus());

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
