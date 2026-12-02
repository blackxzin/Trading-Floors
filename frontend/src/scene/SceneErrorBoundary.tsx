import { Component, type ReactNode } from "react";

// Keeps the HUD/panels usable even if the 3D scene fails (no WebGL2, driver issue, etc.) — the
// office is the only thing that goes down, not the replay controls or the accessible panels.
export class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="scene-fallback" role="alert">
          3D scene unavailable (no WebGL). Panels and replay controls still work.
        </div>
      );
    }
    return this.props.children;
  }
}
