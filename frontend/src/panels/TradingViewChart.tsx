import { useEffect, useRef, useState } from "react";

const PROVIDER_SYMBOLS: Record<string, string> = {
  BTCUSD: "BITSTAMP:BTCUSD",
  XAUUSD: "OANDA:XAUUSD",
  EURUSD: "OANDA:EURUSD",
  US500: "OANDA:SPX500USD",
};

const WIDGET_SCRIPT = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";

export function tradingViewSymbol(symbol: string | undefined): string | null {
  const canonical = symbol?.endsWith("m") ? symbol.slice(0, -1) : symbol;
  return canonical ? PROVIDER_SYMBOLS[canonical] ?? null : null;
}

/** Independent provider reference; never used for orders, risk, or backend quote state. */
export function TradingViewChart({ symbol }: { symbol: string }) {
  const providerSymbol = tradingViewSymbol(symbol);
  const widgetRoot = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "unavailable">("loading");

  useEffect(() => {
    const root = widgetRoot.current;
    if (!root || !providerSymbol) {
      setStatus("unavailable");
      return;
    }
    setStatus("loading");
    root.replaceChildren();

    const observer = new MutationObserver(() => {
      const frame = root.querySelector("iframe");
      if (frame) {
        frame.title = `TradingView provider chart · ${providerSymbol}`;
        frame.loading = "lazy";
        setStatus("loaded");
      }
    });
    observer.observe(root, { childList: true, subtree: true });

    const script = document.createElement("script");
    script.src = WIDGET_SCRIPT;
    script.async = true;
    script.type = "text/javascript";
    script.textContent = JSON.stringify({
      autosize: true,
      symbol: providerSymbol,
      interval: "60",
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      allow_symbol_change: false,
      hide_top_toolbar: true,
      hide_side_toolbar: true,
      withdateranges: true,
      save_image: false,
      support_host: "https://www.tradingview.com",
    });
    script.onerror = () => setStatus("unavailable");
    root.appendChild(script);

    return () => {
      observer.disconnect();
      root.replaceChildren();
    };
  }, [providerSymbol]);

  if (!providerSymbol) {
    return <p className="panel-error">TradingView chart unavailable for this symbol.</p>;
  }

  return (
    <section className="tradingview-reference" aria-label={`TradingView market reference ${providerSymbol}`}>
      <p className="market-quote-readout">
        TradingView provider data · {providerSymbol} · freshness/status shown by provider, not verified by this app · not Exness execution data.
      </p>
      <div ref={widgetRoot} className="tradingview-chart-widget" aria-label={`provider chart ${providerSymbol}`} />
      {status === "loading" && <small role="status">Loading TradingView provider chart…</small>}
      {status === "unavailable" && <p className="panel-error" role="status">TradingView embed unavailable. No provider quote shown.</p>}
      <a href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(providerSymbol)}`} target="_blank" rel="noopener noreferrer">
        Open provider chart · {providerSymbol}
      </a>
    </section>
  );
}
