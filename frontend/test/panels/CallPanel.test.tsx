import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CallPanel } from "../../src/panels/CallPanel";
import { useOfficeStore } from "../../src/store/officeStore";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { call: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("CallPanel", () => {
  it("renders untrusted transcript as text, not HTML", async () => {
    const call = {
      callId: "call_1",
      fromAgentId: "agt_a",
      toAgentIds: ["agt_b"],
      topic: { kind: "NEWS", id: "missing_news" },
      fromPhone: "LOUNGE" as const,
      startedAt: "2026-12-02T10:00:00Z",
      endedAt: "2026-12-02T10:01:00Z",
      summary: "A short summary",
      lines: [{ agentId: "agt_a", text: "<img src=x onerror=alert(1)>" }],
      outcomeRefs: [{ kind: "NEWS", id: "unknown_id" }],
    };
    vi.mocked(api.call).mockResolvedValue(call);
    useOfficeStore.setState({
      calls: { call_1: call },
      agents: {
        agt_a: { agentId: "agt_a", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "d1", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "" },
        agt_b: { agentId: "agt_b", name: "Caio", personality: "", specialty: "GOLD", floor: "LAB", deskId: "d2", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "" },
      },
      news: [],
      hypotheses: {},
    });

    render(<CallPanel callId="call_1" onClose={vi.fn()} />);
    expect(await screen.findByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("NEWS · missing_news")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(api.call).toHaveBeenCalledWith("call_1");
  });
});
