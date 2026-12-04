import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TvPanel } from "../../src/panels/TvPanel";
import { api } from "../../src/api/client";
import { useOfficeStore } from "../../src/store/officeStore";

vi.mock("../../src/api/client", () => ({
  api: { news: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

const ORIGINAL_ENV = { ...import.meta.env };

afterEach(() => {
  Object.assign(import.meta.env, ORIGINAL_ENV);
});

describe("TvPanel", () => {
  it("renders partial feed metadata without crashing when backend sources are absent", async () => {
    vi.mocked(api.news).mockResolvedValue({ items: [] });
    useOfficeStore.setState({ newsFeed: { status: "DELAYED" } });
    render(<TvPanel onPinFloating={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/Feed: DELAYED/)).toBeInTheDocument();
    expect(screen.getByText(/source details unavailable/)).toBeInTheDocument();
  });

  it("renders headline history with a real http(s) link, and a plain-text headline otherwise", async () => {
    vi.mocked(api.news).mockResolvedValue({
      items: [
        { newsId: "n1", headline: "Rates held steady", source: "Wire", url: "https://example.com/a", publishedAt: "2026-01-05T13:00:00Z", feed: "REPLAY", markets: [] },
        { newsId: "n2", headline: "Local note, no url", source: "Desk", publishedAt: "2026-01-05T13:00:00Z", feed: "REPLAY", markets: [] },
      ],
    });
    render(<TvPanel onPinFloating={vi.fn()} onClose={vi.fn()} />);
    const link = await screen.findByRole("link", { name: "Rates held steady" });
    expect(link).toHaveAttribute("href", "https://example.com/a");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Local note, no url")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Local note, no url" })).toBeNull();
  });

  it("is a labeled dialog, focused on open", async () => {
    vi.mocked(api.news).mockResolvedValue({ items: [] });
    render(<TvPanel onPinFloating={vi.fn()} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog", { name: "TV" })).toHaveFocus());
  });

  it("live tab: an untrusted override falls back to the configured safe news stream", async () => {
    vi.mocked(api.news).mockResolvedValue({ items: [] });
    import.meta.env.VITE_TV_NEWS_URL = "https://evil.example.com/embed/x";
    render(<TvPanel onPinFloating={vi.fn()} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "live stream" }));
    await userEvent.click(screen.getByRole("button", { name: /24h news/ }));
    expect(document.querySelector("iframe")).toHaveAttribute(
      "src",
      expect.stringContaining("youtube-nocookie.com/embed/HvZt-nh9sGg"),
    );
  });

  it("live tab: an allowlisted source renders the iframe and can be pinned", async () => {
    vi.mocked(api.news).mockResolvedValue({ items: [] });
    import.meta.env.VITE_TV_LOFI_URL = "https://www.youtube-nocookie.com/embed/abc123";
    const onPinFloating = vi.fn();
    render(<TvPanel onPinFloating={onPinFloating} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "live stream" }));
    await userEvent.click(screen.getByRole("button", { name: "lofi" }));
    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("src")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc123\?/);
    expect(iframe?.getAttribute("src")).toContain("autoplay=0");
    await userEvent.click(screen.getByRole("button", { name: "pin floating player" }));
    expect(onPinFloating).toHaveBeenCalledWith("lofi");
  });
});
