import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ReportPanel } from "../../src/panels/ReportPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("ReportPanel", () => {
  it("shows factual snapshot sources and explicitly marks missing rollout data", () => {
    useOfficeStore.setState({
      mode: "REPLAY",
      replay: { sessionId: "s", status: "PAUSED", speed: 1, startTime: "2026-12-03T10:00:00Z", simTime: "2026-12-03T11:00:00Z", endTime: "2026-12-03T12:00:00Z" },
      marketPrices: { BTCUSDm: { symbol: "BTCUSDm", price: "42000", bid: null, ask: null, change: null, time: "2026-12-03T10:59:00Z", source: "fixtures/v1", feed: "REPLAY", freshness: "KNOWN", ageSeconds: 60 } },
      news: [], newsFeed: null, agents: {}, budgets: {}, hypotheses: {},
    });
    render(<ReportPanel onClose={vi.fn()} />);
    expect(screen.getByText(/BTCUSDm: 42000 · fixtures\/v1 · REPLAY\/KNOWN/)).toBeInTheDocument();
    expect(screen.getByText(/Backend pass\/share status unavailable/)).toBeInTheDocument();
  });

  it("only invokes browser print after the explicit button click", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    render(<ReportPanel onClose={vi.fn()} />);
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Print \/ save PDF/i }));
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  });
});
