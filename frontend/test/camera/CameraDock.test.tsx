import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CameraDock } from "../../src/camera/CameraDock";
import type { CameraMode } from "../../src/camera/CameraRig";

// L02 (Boss, Playwright+swiftshader): entering first-person then pressing Escape left the canvas
// intercepting pointer events over the HUD, so "orbit" could never be clicked again. The real
// cross-element hit-test needs a real browser (Boss's l02.mjs); this guards the React-level
// contract the CSS fix depends on: CameraDock must never disable/unmount its own buttons based on
// mode, in any mode, including right after entering and leaving first-person.
function Harness() {
  const [mode, setMode] = useState<CameraMode>("orbit");
  return <CameraDock mode={mode} setMode={setMode} followAgentId={null} setFollowAgentId={() => {}} />;
}

describe("CameraDock", () => {
  it("keeps the orbit/first-person buttons enabled and clickable through a first-person round trip", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const orbitBtn = screen.getByRole("button", { name: "orbit" });
    const firstPersonBtn = screen.getByRole("button", { name: "first-person" });
    expect(orbitBtn).toBeEnabled();
    expect(firstPersonBtn).toBeEnabled();

    await user.click(firstPersonBtn);
    expect(firstPersonBtn).toHaveAttribute("aria-pressed", "true");
    expect(orbitBtn).toBeEnabled(); // still clickable while in first-person

    await user.click(orbitBtn);
    expect(orbitBtn).toHaveAttribute("aria-pressed", "true");
    expect(firstPersonBtn).toBeEnabled();
  });
});
