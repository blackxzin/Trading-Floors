import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatPanel } from "../../src/panels/ChatPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("ChatPanel", () => {
  it("shows backend messages as literal text and resolves only known evidence locally", async () => {
    const openNote = vi.fn();
    useOfficeStore.setState({
      agents: { a1: { agentId: "a1", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "d1", state: "NORMAL", activity: "TALKING", sessionPnl: "0", joinedAt: "t", noteRef: "n.md" } },
      messages: [{ messageId: "m1", fromAgentId: "a1", text: "<img src=x onerror=alert(1)>", refs: [{ kind: "NOTE", id: "Pesquisas/a1.md" }, { kind: "ORDER", id: "ord_1" }, { kind: "NEWS", id: "news_1" }], time: "2026-01-05T13:00:00Z" }],
      news: [{ newsId: "news_1", headline: "Known article", source: "feed", url: "https://news.example/item", publishedAt: "2026-01-05T12:00:00Z", feed: "REPLAY", markets: ["CRYPTO"] }], hypotheses: {}, calls: {},
    });
    render(<ChatPanel onOpenNote={openNote} onOpenCall={vi.fn()} onOpenBoard={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("ORDER · ord_1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Known article" })).toHaveAttribute("rel", "noopener noreferrer");
    await userEvent.click(screen.getByRole("button", { name: "Open vault note" }));
    expect(openNote).toHaveBeenCalledWith("Pesquisas/a1.md");
  });
});
