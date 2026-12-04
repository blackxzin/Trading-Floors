import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AgentResearchAction } from "../../src/panels/AgentResearchAction";
import { api } from "../../src/api/client";
import { useOfficeStore } from "../../src/store/officeStore";

vi.mock("../../src/api/client", () => ({ api: { research: vi.fn() } }));

describe("AgentResearchAction", () => {
  it("shows typed research title/text and opens NOTE references", async () => {
    vi.mocked(api.research).mockResolvedValue({
      title: "Curated research",
      text: "Safe plain text <script> stays text.",
      refs: [{ kind: "NOTE", id: "Trading-Floors/Research-Curated.md" }],
    });
    useOfficeStore.setState({ mode: "REPLAY", news: [], hypotheses: {}, calls: {} });
    const onOpenNote = vi.fn();
    render(<AgentResearchAction agentId="agt_crypto" agentName="Bia" mode="REPLAY" onOpenNote={onOpenNote} />);

    expect(screen.getByRole("region", { name: "agent research for Bia" })).toHaveTextContent("Request agent: Bia · agt_crypto");
    expect(screen.getByText(/provider and sent context sources are unavailable/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "research" }));

    expect(await screen.findByRole("heading", { name: "Curated research" })).toBeInTheDocument();
    expect(screen.getByText("Safe plain text <script> stays text.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open vault note" }));
    expect(onOpenNote).toHaveBeenCalledWith("Trading-Floors/Research-Curated.md", "Research note");
    expect(api.research).toHaveBeenCalledWith("agt_crypto", expect.any(String));
  });

  it("disables research in LIVE without sending a request", async () => {
    useOfficeStore.setState({ mode: "LIVE" });
    render(<AgentResearchAction agentId="agt_crypto" mode="LIVE" />);

    expect(screen.getByRole("button", { name: "research" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Research only runs in REPLAY.");
    expect(api.research).not.toHaveBeenCalled();
  });

  it("shows backend error detail plainly", async () => {
    vi.mocked(api.research).mockRejectedValue(new Error("Pesquisa de estratégia exige o modo REPLAY."));
    render(<AgentResearchAction agentId="agt_crypto" mode="REPLAY" />);

    await userEvent.click(screen.getByRole("button", { name: "research" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Research unavailable: Pesquisa de estratégia exige o modo REPLAY.");
  });

  it("reuses the idempotency key when retrying an ambiguous failure", async () => {
    vi.mocked(api.research)
      .mockRejectedValueOnce(new Error("request timed out"))
      .mockResolvedValueOnce({ title: "Retry result", text: "Recovered safely", refs: [] });
    render(<AgentResearchAction agentId="agt_crypto" mode="REPLAY" />);

    await userEvent.click(screen.getByRole("button", { name: "research" }));
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "retry research" }));

    expect(await screen.findByRole("heading", { name: "Retry result" })).toBeInTheDocument();
    const calls = vi.mocked(api.research).mock.calls;
    expect(calls.at(-1)?.[1]).toBeTruthy();
    expect(calls.at(-1)?.[1]).toBe(calls.at(-2)?.[1]);
  });
});
