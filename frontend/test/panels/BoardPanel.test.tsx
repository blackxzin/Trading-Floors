import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { BoardPanel } from "../../src/panels/BoardPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("BoardPanel", () => {
  it("renders a card with author, market, status, evidence count and the vault note as text", async () => {
    useOfficeStore.setState({
      agents: { agt_crypto: { agentId: "agt_crypto", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "desk_lab_1", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "n" } },
      hypotheses: {
        hyp_1: {
          hypothesisId: "hyp_1",
          authorAgentId: "agt_crypto",
          market: "CRYPTO",
          title: "Breakout continuation",
          status: "VALIDATED",
          evidence: [{ kind: "CHART", id: "c1" }],
          testIds: ["t1"],
          noteRef: "Pesquisas/hyp_1.md",
          updatedAt: "2026-01-05T13:00:00Z",
        },
      },
    });
    render(<BoardPanel onClose={vi.fn()} />);
    expect(screen.getByText("Breakout continuation")).toBeInTheDocument();
    const meta = screen.getByText(/Bia/);
    expect(meta.textContent).toContain("crypto");
    expect(meta.textContent).toContain("validated in test");
    expect(meta.textContent).toContain("evidence: 1");
    expect(meta.textContent).toContain("Pesquisas/hyp_1.md");
    // noteRef is a vault-relative path, not a URL: must never be a clickable anchor (SafeLink's rule)
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is a labeled dialog, focused on open", async () => {
    useOfficeStore.setState({ agents: {}, hypotheses: {} });
    render(<BoardPanel onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog", { name: "hypothesis board" })).toHaveFocus());
  });
});
