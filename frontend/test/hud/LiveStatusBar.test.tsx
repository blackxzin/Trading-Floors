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

  it("shows REPLAY as virtual-only without implying a live broker connection", () => {
    useOfficeStore.setState({
      mode: "REPLAY",
      haltReason: null,
      brokers: [{ broker: "SIMULATOR", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: true }],
      globalPause: { paused: false },
    });
    render(<LiveStatusBar />);
    expect(screen.getByText("REPLAY")).toBeInTheDocument();
    expect(screen.getByText(/virtual orders only/)).toBeInTheDocument();
    expect(screen.getByText(/no live broker orders/)).toBeInTheDocument();
  });

  it("shows LIVE DEMO from snapshot mode, even if the broker bridge is down", () => {
    useOfficeStore.setState({
      mode: "LIVE",
      haltReason: null,
      brokers: [{ broker: "EXNESS_DEMO", connected: false, accountMode: "DEMO", stateCertain: false, acceptingOrders: false }],
      globalPause: { paused: false },
    });
    render(<LiveStatusBar />);
    expect(screen.getByText("LIVE DEMO")).toBeInTheDocument();
    expect(screen.getByText(/bridge down/)).toBeInTheDocument();
  });

  it("shows the backend's haltReason by the pause button", () => {
    useOfficeStore.setState({
      mode: "LIVE",
      haltReason: "day loss limit reached",
      brokers: [{ broker: "EXNESS_DEMO", connected: true, accountMode: "DEMO", stateCertain: true, acceptingOrders: false }],
      globalPause: { paused: true },
    });
    render(<LiveStatusBar />);
    expect(screen.getByText(/halted by backend: day loss limit reached/)).toBeInTheDocument();
  });

  it("asks for confirmation before pausing, and calls tradingPause when confirmed", async () => {
    useOfficeStore.setState({
      mode: "REPLAY",
      haltReason: null,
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
