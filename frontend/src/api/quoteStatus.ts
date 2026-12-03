import type { MarketPrice } from "./types";

// Mirrors trading.live.max-quote-age-seconds in the backend. Display clock only; never changes
// the quote or enables an execution action.
export const MAX_LIVE_QUOTE_AGE_SECONDS = 120;

export function quoteDisplayState(quote: MarketPrice | undefined, mode: "LIVE" | "REPLAY", now = Date.now()): string {
  if (!quote) return "UNAVAILABLE";
  if (mode === "REPLAY" || quote.feed === "REPLAY") return "REPLAY";
  if (quote.feed !== "LIVE" || quote.freshness !== "FRESH" || !quote.time) return "DELAYED";
  const at = Date.parse(quote.time);
  if (!Number.isFinite(at) || at > now + 5_000 || now - at > MAX_LIVE_QUOTE_AGE_SECONDS * 1_000) return "DELAYED";
  return "LIVE";
}

export function quoteAgeSeconds(quote: MarketPrice | undefined, mode: "LIVE" | "REPLAY", now = Date.now()): number | null {
  if (!quote) return null;
  if (mode === "REPLAY") return quote.ageSeconds;
  const at = quote.time ? Date.parse(quote.time) : NaN;
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 1_000)) : quote.ageSeconds;
}
