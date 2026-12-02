import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AgentListPanel } from "../../src/panels/AgentListPanel";
import { useOfficeStore } from "../../src/store/officeStore";

describe("AgentListPanel", () => {
  it("gives every agent an HTML opener, independent of the 3D scene (QA gap: no PC opener when WebGL fails)", async () => {
    useOfficeStore.setState({
      agents: {
        agt_crypto: { agentId: "agt_crypto", name: "Bia", personality: "", specialty: "CRYPTO", floor: "LAB", deskId: "d1", state: "NORMAL", activity: "WORKING", sessionPnl: "0", joinedAt: "t", noteRef: "n" },
      },
    });
    const onOpenPc = vi.fn();
    render(<AgentListPanel onOpenPc={onOpenPc} onClose={vi.fn()} />);
    expect(screen.getByText(/Bia/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "open PC" }));
    expect(onOpenPc).toHaveBeenCalledWith("agt_crypto");
  });

  it("is a labeled dialog", () => {
    useOfficeStore.setState({ agents: {} });
    render(<AgentListPanel onOpenPc={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "agents" })).toBeInTheDocument();
  });
});
