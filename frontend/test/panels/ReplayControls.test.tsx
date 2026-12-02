import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReplayControls } from "../../src/panels/ReplayControls";
import { useOfficeStore } from "../../src/store/officeStore";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { replayPlay: vi.fn(), replayPause: vi.fn(), replayStep: vi.fn(), replaySpeed: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("ReplayControls", () => {
  it("disables the controls while disconnected and shows a live status region", () => {
    useOfficeStore.setState({ connected: false, replay: null });
    render(<ReplayControls />);
    expect(screen.getByRole("button", { name: "play" })).toBeDisabled();
    const status = screen.getByText("—");
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("enables the controls when connected and calls the right API on click", async () => {
    useOfficeStore.setState({
      connected: true,
      replay: { sessionId: "s", status: "PAUSED", simTime: "2026-01-05T13:00:00Z", speed: 1, startTime: "t", endTime: "t" },
    });
    vi.mocked(api.replayPlay).mockResolvedValue(undefined);
    render(<ReplayControls />);
    await userEvent.click(screen.getByRole("button", { name: "play" }));
    expect(api.replayPlay).toHaveBeenCalledTimes(1);
  });

  it("shows the error as an alert when a command fails", async () => {
    useOfficeStore.setState({
      connected: true,
      replay: { sessionId: "s", status: "PAUSED", simTime: "2026-01-05T13:00:00Z", speed: 1, startTime: "t", endTime: "t" },
    });
    vi.mocked(api.replayPlay).mockRejectedValue(new Error("refused"));
    render(<ReplayControls />);
    await userEvent.click(screen.getByRole("button", { name: "play" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
