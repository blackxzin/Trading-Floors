import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("document CSP", () => {
  it("permits bundled Three worker blobs without unsafe script directives or broad frames", () => {
    const html = readFileSync("index.html", "utf8");
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
    expect(policy).toContain("script-src 'self' blob: https://s3.tradingview.com");
    expect(policy).toContain("worker-src 'self' blob:");
    expect(policy).toContain("frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.tradingview.com");
    expect(policy).not.toMatch(/'unsafe-(?:eval|inline)'/);
    expect(policy).not.toMatch(/frame-src[^;]*\*/);
  });
});
