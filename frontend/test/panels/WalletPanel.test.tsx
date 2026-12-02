import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WalletPanel } from "../../src/panels/WalletPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("WalletPanel", () => {
  it("shows the global account, global allocation and each agent's round budget", async () => {
    useOfficeStore.setState({
      account: {
        currency: "USD",
        initialBalance: "1800.00",
        balance: "1790.00",
        equity: "1795.00",
        marginUsed: "50.00",
        freeMargin: "1745.00",
        aggregateExposure: "50.00",
        globalLimit: "1800.00",
        allocatedLimits: "200.00",
        allocations: [{ agentId: "agt_crypto", limit: "50.00", marginUsed: "10.00", exposure: "20.00" }],
      },
      round: { roundId: "round_2", index: 2, startTime: "t", endTime: "t", status: "OPEN" },
      budgets: {
        agt_crypto: {
          agentId: "agt_crypto",
          roundId: "round_2",
          limit: "50.00",
          effectiveLimit: "50.00",
          balance: "35.00",
          nextLimit: "25.00",
          maxLoss: "15.00",
          lossUsed: "5.00",
          marginUsed: "10.00",
          approvedStreak: 1,
        },
      },
      agents: {
        agt_crypto: { agentId: "agt_crypto", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "d1", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "n" },
      },
      lastBudgetChange: {
        agt_crypto: { previousLimit: "25.00", reasonCode: "ROUND_APPROVED", reason: "approved round", causeEventId: "evt_1" },
      },
    });

    const onOpenPc = vi.fn();
    render(<WalletPanel onOpenPc={onOpenPc} onClose={vi.fn()} />);

    expect(screen.getByText(/equity 1795\.00/)).toBeInTheDocument();
    expect(screen.getByText(/global limit 1800\.00/)).toBeInTheDocument();
    expect(screen.getByText(/round 2/)).toBeInTheDocument();
    expect(screen.getByText(/margin used 10\.00 · exposure 20\.00/)).toBeInTheDocument();
    expect(screen.getByText(/round cap 50\.00/)).toBeInTheDocument();
    expect(screen.getByText(/next cap 25\.00/)).toBeInTheDocument();
    expect(screen.getByText(/loss used 5\.00/)).toBeInTheDocument();
    expect(screen.getByText(/streak 1/)).toBeInTheDocument();
    expect(screen.getByText(/last change: 25\.00 → 50\.00 \(round_approved: approved round\)/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "open PC" }));
    expect(onOpenPc).toHaveBeenCalledWith("agt_crypto");
  });

  it("shows '–' for a round's max loss before the backend has computed one (live backend sends null)", () => {
    useOfficeStore.setState({
      account: {
        currency: "USD",
        initialBalance: "1800.00",
        balance: "1800.00",
        equity: "1800.00",
        marginUsed: "0.00",
        freeMargin: "1800.00",
        aggregateExposure: "0.00",
        globalLimit: "300.00",
        allocatedLimits: "200.00",
        allocations: [],
      },
      round: null,
      lastBudgetChange: {},
      budgets: {
        agt_gold: {
          agentId: "agt_gold",
          roundId: "round_1",
          limit: "50.00",
          effectiveLimit: "50.00",
          balance: "50.00",
          nextLimit: null,
          maxLoss: null,
          lossUsed: "0.00",
          marginUsed: "0.00",
          approvedStreak: 0,
        },
      },
      agents: {
        agt_gold: { agentId: "agt_gold", name: "Otávio", personality: "", specialty: "GOLD", floor: "LAB", deskId: "d2", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "n" },
      },
    });
    render(<WalletPanel onOpenPc={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/max loss –/)).toBeInTheDocument();
  });

  it("is a labeled dialog and shows a loading state before the account arrives", () => {
    useOfficeStore.setState({ account: null, round: null, budgets: {}, agents: {} });
    render(<WalletPanel onOpenPc={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "wallet" })).toBeInTheDocument();
    expect(screen.getByText("loading…")).toBeInTheDocument();
  });
});
