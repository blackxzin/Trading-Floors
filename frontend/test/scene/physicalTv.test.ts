import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("physical lounge TV overlay", () => {
  it("matches the 2 × 1.125 screen at Html distanceFactor 8 and respects scene occlusion", () => {
    const roof = readFileSync("src/scene/Rooftop.tsx", "utf8");
    const css = readFileSync("src/styles.css", "utf8");
    expect(roof).toMatch(/Html transform center distanceFactor=\{8\} occlude/);
    expect(css).toMatch(/\.physical-tv-embed\s*\{[^}]*width:\s*100px;[^}]*height:\s*56\.25px;/s);
    expect(roof).toContain("<planeGeometry args={[2, 1.125]} />");
  });
});
