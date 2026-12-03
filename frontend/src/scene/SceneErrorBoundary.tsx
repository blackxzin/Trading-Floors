import { Component, type ReactNode } from "react";

// Keeps the HUD/panels usable even if the 3D scene fails (no WebGL2, driver issue, etc.) — the
// office is the only thing that goes down, not the replay controls or the accessible panels.
export class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; reason: string }> {
  state = { failed: false, reason: "" };

  static getDerivedStateFromError(error: unknown) {
    const reason = error instanceof Error ? error.message : "Unknown scene error";
    return { failed: true, reason: reason.slice(0, 240) };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="scene-fallback" role="alert">
          3D scene unavailable: {this.state.reason}. Panels and replay controls still work.
        </div>
      );
    }
    return this.props.children;
  }
}
