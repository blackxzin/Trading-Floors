import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResearchPanel } from "../../src/panels/ResearchPanel";
import { api } from "../../src/api/client";

vi.mock("../../src/api/client", () => ({
  api: { note: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

describe("ResearchPanel", () => {
  it("loads the exact vault ref and keeps note markdown as plain text", async () => {
    vi.mocked(api.note).mockResolvedValue({
      noteRef: "Pesquisas/rookie.md",
      frontmatter: {},
      markdown: "<img src=x onerror=alert(1)>",
      obsidianUri: "https://invalid.example",
    });
    render(<ResearchPanel noteRef="Pesquisas/rookie.md" onClose={vi.fn()} />);
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    expect(api.note).toHaveBeenCalledWith("Pesquisas/rookie.md");
  });
});
