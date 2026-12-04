import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DirectorPanel } from "../../src/panels/DirectorPanel";
import { useOfficeStore } from "../../src/store/officeStore";

const agent = (agentId: string, role?: "TRADER" | "SUPPORT", strategyId?: string, symbol?: string) => ({
  agentId,
  name: agentId,
  role,
  strategyId,
  symbol,
  personality: "",
  specialty: "CRYPTO" as const,
  floor: "LAB" as const,
  deskId: `desk-${agentId}`,
  state: "NORMAL" as const,
  activity: "WORKING" as const,
  sessionPnl: "100.00",
  joinedAt: "2026-01-01T00:00:00Z",
  noteRef: "",
});

describe("DirectorPanel roster roles", () => {
  it("shows backend roles and never exposes budgets for support or missing roles", () => {
    useOfficeStore.setState({
      agents: {
        Mural: agent("Mural", "SUPPORT"),
        Trader: agent("Trader", "TRADER", "strategy-1", "BTCUSDm"),
        Unknown: agent("Unknown", undefined, "legacy-strategy", "BTCUSDm"),
      },
      budgets: {
        Mural: { agentId: "Mural", roundId: "r1", limit: "999.99", effectiveLimit: "999.99", balance: "999.99", nextLimit: null, maxLoss: "0", lossUsed: "0", marginUsed: "0", approvedStreak: 0 },
        Trader: { agentId: "Trader", roundId: "r1", limit: "50.00", effectiveLimit: "50.00", balance: "40.00", nextLimit: null, maxLoss: "10", lossUsed: "0", marginUsed: "0", approvedStreak: 1 },
        Unknown: { agentId: "Unknown", roundId: "r1", limit: "888.88", effectiveLimit: "888.88", balance: "888.88", nextLimit: null, maxLoss: "0", lossUsed: "0", marginUsed: "0", approvedStreak: 0 },
      },
      account: null,
      portfolios: {},
      marketPrices: {},
      mode: "REPLAY",
    });
    expect(useOfficeStore.getState().budgets.Trader?.balance).toBe("40.00");

    render(<DirectorPanel onClose={vi.fn()} onOpenPc={vi.fn()} />);

    expect(screen.getByText("Trader · Laboratório · CRYPTO")).toBeInTheDocument();
    expect(screen.getByText("Suporte · sem execução · Laboratório · CRYPTO")).toBeInTheDocument();
    expect(screen.getByText("Função não definida · Laboratório · CRYPTO")).toBeInTheDocument();
    expect(screen.getByText("papel pendente")).toBeInTheDocument();
    expect(screen.getByText(/saldo do trader: \$40\.00/i)).toBeInTheDocument();
    expect(screen.getByText("Bot de suporte; sem carteira ou orçamento de trading.")).toBeInTheDocument();
    expect(screen.getByText("Dados de função incompletos; orçamento oculto.")).toBeInTheDocument();
    expect(screen.queryByText(/999\.99|888\.88|saldo do bot/i)).not.toBeInTheDocument();
    expect(screen.getByText(/indisponível na API/i)).toBeInTheDocument();
    expect(screen.getByText(/resposta não informa provedor usado nem fontes de contexto enviadas/i)).toBeInTheDocument();
    expect(screen.getByText(/não oferece conector externo de IA/i)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /ferramenta/i })).not.toBeInTheDocument();
  });
});
