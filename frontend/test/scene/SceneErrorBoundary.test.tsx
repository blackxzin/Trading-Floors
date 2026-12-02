import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SceneErrorBoundary } from "../../src/scene/SceneErrorBoundary";

function Boom(): never {
  throw new Error("no WebGL2");
}

describe("SceneErrorBoundary", () => {
  it("renders children normally when the scene doesn't throw", () => {
    render(
      <SceneErrorBoundary>
        <div>3D scene</div>
      </SceneErrorBoundary>,
    );
    expect(screen.getByText("3D scene")).toBeInTheDocument();
  });

  it("falls back to a message instead of taking down the whole app when the scene throws", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {}); // React logs the boundary error; keep test output clean
    render(
      <SceneErrorBoundary>
        <Boom />
      </SceneErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/3D scene unavailable/);
    spy.mockRestore();
  });
});
