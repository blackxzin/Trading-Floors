import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BoardPanel } from "../../src/panels/BoardPanel";
import { useOfficeStore } from "../../src/store/officeStore";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { note: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("BoardPanel", () => {
  it("renders a card with author, market, status and evidence count", async () => {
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
    const meta = screen.getByText(/validated in test/);
    expect(meta.closest("li")).toHaveTextContent("Bia");
    expect(meta).toHaveTextContent("crypto");
    expect(meta).toHaveTextContent("evidence: 1");
    // noteRef is a vault-relative path, not a URL: never a bare anchor built from it directly
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("asks the backend for the note's obsidianUri and navigates there on 'open note in Obsidian'", async () => {
    useOfficeStore.setState({
      agents: {},
      hypotheses: {
        hyp_1: {
          hypothesisId: "hyp_1",
          authorAgentId: "agt_crypto",
          market: "CRYPTO",
          title: "Breakout continuation",
          status: "VALIDATED",
          evidence: [],
          testIds: [],
          noteRef: "Pesquisas/hyp_1.md",
          updatedAt: "2026-01-05T13:00:00Z",
        },
      },
    });
    vi.mocked(api.note).mockResolvedValue({
      noteRef: "Pesquisas/hyp_1.md",
      frontmatter: {},
      markdown: "# Breakout\n\nRSI crossed up.",
      obsidianUri: "obsidian://open?path=%2Fvault%2FPesquisas%2Fhyp_1.md",
    });
    const assign = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", { value: { ...originalLocation, assign }, writable: true });
    render(<BoardPanel onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "open note in Obsidian" }));
    expect(api.note).toHaveBeenCalledWith("Pesquisas/hyp_1.md");
    await waitFor(() => expect(assign).toHaveBeenCalledWith("obsidian://open?path=%2Fvault%2FPesquisas%2Fhyp_1.md"));
    // QA: obsidian: is a custom protocol some browsers silently no-op on (no error, no event), so
    // the note's path/markdown is always shown too, not only as a fallback on failure.
    expect(screen.getByText("Pesquisas/hyp_1.md")).toBeInTheDocument();
    expect(screen.getByText(/RSI crossed up/)).toBeInTheDocument();
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  it("rejects a malformed obsidianUri instead of navigating, and still shows the note preview", async () => {
    useOfficeStore.setState({
      agents: {},
      hypotheses: {
        hyp_1: { hypothesisId: "hyp_1", authorAgentId: "agt_crypto", market: "CRYPTO", title: "t", status: "PROPOSED", evidence: [], testIds: [], noteRef: "n.md", updatedAt: "1" },
      },
    });
    vi.mocked(api.note).mockResolvedValue({ noteRef: "n.md", frontmatter: {}, markdown: "body", obsidianUri: "https://evil.example/open" });
    const assign = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", { value: { ...originalLocation, assign }, writable: true });
    render(<BoardPanel onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "open note in Obsidian" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/looks wrong/);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByText("body")).toBeInTheDocument(); // the fallback preview still shows
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  it("shows a plain error, never a raw exception, when the note can't be fetched", async () => {
    vi.mocked(api.note).mockRejectedValue(new Error("network down"));
    useOfficeStore.setState({
      agents: {},
      hypotheses: {
        hyp_1: { hypothesisId: "hyp_1", authorAgentId: "agt_crypto", market: "CRYPTO", title: "t", status: "PROPOSED", evidence: [], testIds: [], noteRef: "n.md", updatedAt: "1" },
      },
    });
    render(<BoardPanel onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "open note in Obsidian" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("could not open that note");
    expect(alert.textContent).not.toContain("Error");
    expect(alert.textContent).not.toMatch(/\bat \S+:\d+/); // no stack-trace frame leaked
  });

  it("is a labeled dialog, focused on open", async () => {
    useOfficeStore.setState({ agents: {}, hypotheses: {} });
    render(<BoardPanel onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog", { name: "hypothesis board" })).toHaveFocus());
  });
});
