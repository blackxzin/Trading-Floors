import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LiveStatusBar } from "../../src/hud/LiveStatusBar";
import { useOfficeStore } from "../../src/store/officeStore";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { tradingPause: vi.fn(), tradingResume: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("LiveStatusBar", () => {
  beforeEach(() => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("shows REPLAY when only the SIMULATOR broker is connected", () => {
    useOfficeStore.setState({
      brokers: [{ broker: "SIMULATOR", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: true }],
      globalPause: { paused: false },
    });
    render(<LiveStatusBar />);
    expect(screen.getByText("REPLAY")).toBeInTheDocument();
    expect(screen.getByText(/bridge up/)).toBeInTheDocument();
    expect(screen.getByText(/reconciled/)).toBeInTheDocument();
  });

  it("shows LIVE DEMO when a real broker (EXNESS_DEMO) is connected", () => {
    useOfficeStore.setState({
      brokers: [
        { broker: "SIMULATOR", connected: false, accountMode: "DEMO", stateCertain: true, acceptingOrders: false },
        { broker: "EXNESS_DEMO", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: true },
      ],
      globalPause: { paused: false },
    });
    render(<LiveStatusBar />);
    expect(screen.getByText("LIVE DEMO")).toBeInTheDocument();
  });

  it("asks for confirmation before pausing, and calls tradingPause when confirmed", async () => {
    useOfficeStore.setState({
      brokers: [{ broker: "SIMULATOR", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: true }],
      globalPause: { paused: false },
    });
    vi.mocked(api.tradingPause).mockResolvedValue(undefined);
    render(<LiveStatusBar />);
    await userEvent.click(screen.getByRole("button", { name: "pause trading" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(api.tradingPause).toHaveBeenCalledTimes(1);
  });

  it("does not call the API when the confirm is declined", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    useOfficeStore.setState({
      brokers: [{ broker: "SIMULATOR", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: true }],
      globalPause: { paused: false },
    });
    render(<LiveStatusBar />);
    await userEvent.click(screen.getByRole("button", { name: "pause trading" }));
    expect(api.tradingPause).not.toHaveBeenCalled();
  });

  it("shows 'resume trading' and calls tradingResume when already paused", async () => {
    useOfficeStore.setState({
      brokers: [{ broker: "SIMULATOR", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: false }],
      globalPause: { paused: true },
    });
    vi.mocked(api.tradingResume).mockResolvedValue(undefined);
    render(<LiveStatusBar />);
    await userEvent.click(screen.getByRole("button", { name: "resume trading" }));
    expect(api.tradingResume).toHaveBeenCalledTimes(1);
  });
});
