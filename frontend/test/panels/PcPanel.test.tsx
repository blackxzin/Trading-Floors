import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PcPanel, lastDecisionText, totalFees } from "../../src/panels/PcPanel";
import { api } from "../../src/api/client";
import type { AgentChart, AgentDetail } from "../../src/api/types";

vi.mock("../../src/api/client", () => ({
  api: { agent: vi.fn(), agentChart: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

function detail(overrides: Partial<AgentDetail> = {}): AgentDetail {
  return {
    agent: {
      agentId: "agt_crypto",
      name: "Bia",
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

describe("totalFees", () => {
  it("sums the fee of every fill", () => {
    const fills: AgentChart["fills"] = [
      { fillId: "f1", price: "1", volume: "1", fee: "0.01", time: "t" },
      { fillId: "f2", price: "1", volume: "1", fee: "0.02", time: "t" },
    ];
    expect(totalFees(fills)).toBeCloseTo(0.03);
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
    expect(screen.getByText(/CRYPTO/)).toBeInTheDocument();
    expect(screen.getByText(/\b0\.00\b/)).toBeInTheDocument(); // session P&L; "50.00" (the budget limit) must not match
    expect(screen.getByText(/normal/)).toBeInTheDocument();
    expect(screen.getByText(/approved test and uptrend/)).toBeInTheDocument();
  });

  it("loads and shows the chart's execution cost (fills/fees) when the agent has a symbol (QA gap)", async () => {
    vi.mocked(api.agent).mockResolvedValue(detail({ agent: { ...detail().agent, symbol: "BTCUSD" } }));
    vi.mocked(api.agentChart).mockResolvedValue({
      bars: [{ time: "t", open: "1", high: "1", low: "1", close: "42000.00" }],
      fills: [{ fillId: "f1", price: "42000.00", volume: "0.01", fee: "0.42", time: "t" }],
    });
    const { container } = render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await waitFor(() => expect(api.agentChart).toHaveBeenCalledWith("agt_crypto", "BTCUSD"));
    await waitFor(() => expect(container.querySelector(".panel-sparkline")?.textContent).toContain("42000.00"));
    expect(screen.getByText(/fee 0\.42/)).toBeInTheDocument();
    expect(screen.getByText(/total fees: 0\.42/)).toBeInTheDocument();
  });

  it("shows an alert on a load error", async () => {
    vi.mocked(api.agent).mockRejectedValue(new Error("boom"));
    render(<PcPanel agentId="agt_crypto" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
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
