import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TradingViewChart, tradingViewSymbol } from "../../src/panels/TradingViewChart";

describe("TradingViewChart", () => {
  it("maps supported backend symbols to explicit public provider symbols", () => {
    expect(tradingViewSymbol("BTCUSD")).toBe("BITSTAMP:BTCUSD");
    expect(tradingViewSymbol("XAUUSDm")).toBe("OANDA:XAUUSD");
    expect(tradingViewSymbol("EURUSD")).toBe("OANDA:EURUSD");
    expect(tradingViewSymbol("US500")).toBe("OANDA:SPX500USD");
    expect(tradingViewSymbol("UNKNOWN")).toBeNull();
  });

  it("labels provider freshness as unverified here and keeps chart separate from Exness execution data", () => {
    const { container } = render(<TradingViewChart symbol="BTCUSD" />);
    expect(screen.getByText(/TradingView provider data · BITSTAMP:BTCUSD/)).toBeInTheDocument();
    expect(screen.getByText(/freshness\/status shown by provider, not verified by this app/)).toBeInTheDocument();
    expect(screen.getByText(/not Exness execution data/)).toBeInTheDocument();
    expect(container.querySelector("script")?.getAttribute("src")).toBe(
      "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js",
    );
    expect(container.querySelector("script")?.textContent).toContain('"symbol":"BITSTAMP:BTCUSD"');
  });
});
