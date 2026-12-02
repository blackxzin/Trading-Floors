import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WalletPanel } from "../../src/panels/WalletPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("WalletPanel", () => {
  it("shows the global demo account and each agent's round cap/balance/margin/max loss", async () => {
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
      },
      budgets: {
        agt_crypto: { agentId: "agt_crypto", roundId: "r1", limit: "50.00", balance: "35.00", nextLimit: "25.00", maxLoss: "15.00", marginUsed: "10.00" },
      },
      agents: {
        agt_crypto: { agentId: "agt_crypto", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "d1", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "n" },
      },
    });

    const onOpenPc = vi.fn();
    render(<WalletPanel onOpenPc={onOpenPc} onClose={vi.fn()} />);

    expect(screen.getByText(/equity 1795\.00/)).toBeInTheDocument();
    expect(screen.getByText(/global limit 1800\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Bia/)).toBeInTheDocument();
    expect(screen.getByText(/round cap 50\.00/)).toBeInTheDocument();
    expect(screen.getByText(/next cap 25\.00/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "open PC" }));
    expect(onOpenPc).toHaveBeenCalledWith("agt_crypto");
  });

  it("is a labeled dialog and shows a loading state before the account arrives", () => {
    useOfficeStore.setState({ account: null, budgets: {}, agents: {} });
    render(<WalletPanel onOpenPc={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "wallet" })).toBeInTheDocument();
    expect(screen.getByText("loading…")).toBeInTheDocument();
  });
});
