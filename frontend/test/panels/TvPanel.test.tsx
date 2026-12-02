import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { TvPanel } from "../../src/panels/TvPanel";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { news: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("TvPanel", () => {
  it("renders headline history with a real http(s) link, and a plain-text headline otherwise", async () => {
    vi.mocked(api.news).mockResolvedValue({
      items: [
        { newsId: "n1", headline: "Rates held steady", source: "Wire", url: "https://example.com/a", publishedAt: "2026-01-05T13:00:00Z", feed: "REPLAY", markets: [] },
        { newsId: "n2", headline: "Local note, no url", source: "Desk", publishedAt: "2026-01-05T13:00:00Z", feed: "REPLAY", markets: [] },
      ],
    });
    render(<TvPanel onClose={vi.fn()} />);
    const link = await screen.findByRole("link", { name: "Rates held steady" });
    expect(link).toHaveAttribute("href", "https://example.com/a");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Local note, no url")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Local note, no url" })).toBeNull();
  });

  it("is a labeled dialog, focused on open", async () => {
    vi.mocked(api.news).mockResolvedValue({ items: [] });
    render(<TvPanel onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog", { name: "TV: news history" })).toHaveFocus());
  });
});
