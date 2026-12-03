import { describe, expect, it } from "vitest";
import { buildEmbedSrc, getTvSources, isAllowedEmbedUrl } from "../../src/config/tv";

describe("isAllowedEmbedUrl", () => {
  it("accepts https youtube-nocookie.com and youtube.com /embed/ URLs", () => {
    expect(isAllowedEmbedUrl("https://www.youtube-nocookie.com/embed/abc123")).toBe(true);
    expect(isAllowedEmbedUrl("https://www.youtube.com/embed/abc123")).toBe(true);
  });

  it("rejects other hosts, http, and non-embed paths", () => {
    expect(isAllowedEmbedUrl("https://evil.example.com/embed/abc123")).toBe(false);
    expect(isAllowedEmbedUrl("http://www.youtube-nocookie.com/embed/abc123")).toBe(false);
    expect(isAllowedEmbedUrl("https://www.youtube.com/watch?v=abc123")).toBe(false);
    expect(isAllowedEmbedUrl("not a url")).toBe(false);
  });
});

describe("buildEmbedSrc", () => {
  it("defaults autoplay/mute off, and sets both when opted in", () => {
    const off = buildEmbedSrc("https://www.youtube-nocookie.com/embed/abc123", false);
    expect(off).toContain("autoplay=0");
    expect(off).toContain("mute=0");
    const on = buildEmbedSrc("https://www.youtube-nocookie.com/embed/abc123", true);
    expect(on).toContain("autoplay=1");
    expect(on).toContain("mute=1");
  });
});

describe("getTvSources", () => {
  it("uses the public Bloomberg live stream when no news embed is configured", () => {
    import.meta.env.VITE_TV_NEWS_URL = "";
    expect(getTvSources().news).toBe("https://www.youtube-nocookie.com/embed/live_stream?channel=UCIALMKvObZNtJ6AmdCLP7Lg");
  });

  it("does not use an untrusted news embed override", () => {
    import.meta.env.VITE_TV_NEWS_URL = "https://evil.example.com/embed/x";
    expect(getTvSources().news).toBe("https://www.youtube-nocookie.com/embed/live_stream?channel=UCIALMKvObZNtJ6AmdCLP7Lg");
  });
});
