import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { AgentChart, AgentDetail, RawFill } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { quoteAgeSeconds, quoteDisplayState } from "../api/quoteStatus";
import { Panel } from "./Panel";
import { AgentResearchAction } from "./AgentResearchAction";
import { TradingViewChart } from "./TradingViewChart";

export function lastDecisionText(d: AgentDetail["lastDecision"]): string {
  return d || "none yet";
}

export interface NormalizedFill {
  id: string;
  price: string;
  fee: string;
  volume: string;
}

// The backend's chart fills are currently full Order objects, not the contract's {fillId, price,
// volume, fee} (QA, Phase 1): read whichever field name is actually there instead of assuming one,
// so a price/fee doesn't silently render as blank, and give every row a stable id for React's key
// (two different orders sharing the same missing `fillId` was the "duplicate key" warning).
export function normalizeFill(raw: RawFill, index: number): NormalizedFill {
  return {
    id: String(raw.fillId ?? raw.orderId ?? `fill_${index}`),
    price: String(raw.price ?? raw.avgFillPrice ?? ""),
    fee: String(raw.fee ?? raw.fees ?? "0"),
    volume: String(raw.volume ?? ""),
  };
}

export function totalFees(fills: NormalizedFill[]): number {
  return fills.reduce((sum, f) => sum + Number(f.fee || 0), 0);
}

function PriceChart({ bars }: { bars: AgentChart["bars"] }) {
  const values = bars.slice(-36).map((bar) => Number(bar.close)).filter(Number.isFinite);
  if (values.length < 2) return <p className="panel-sparkline">Waiting for two backend bars.</p>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${36 - ((value - min) / span) * 32}`).join(" ");
  return (
    <svg className="price-chart" viewBox="0 0 100 40" role="img" aria-label={`Backend price chart, ${values.length} bars; first ${values[0]}, latest ${values.at(-1)}`}>
      <polyline points={points} fill="none" stroke="#7ee0ae" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function isRookie(agent: AgentDetail["agent"]): boolean {
  return agent.agentId.toLowerCase().includes("rookie") || /rookie|novato/i.test(agent.personality);
}

// Clicking an agent's monitor: asset, session P&L, state and last-decision reason at minimum
// (Boss's Phase 1 ask), plus budget/goals/criteria/orders/chart data the contract already exposes
// in one GET /agents/{id} (section 5). All backend text rendered with textContent-equivalent JSX,
// never dangerouslySetInnerHTML.
export function PcPanel({ agentId, onOpenNote, onClose }: { agentId: string; onOpenNote?: (noteRef: string, title: string) => void; onClose: () => void }) {
  const marketPrices = useOfficeStore((s) => s.marketPrices);
  const mode = useOfficeStore((s) => s.mode);
  const [quoteNow, setQuoteNow] = useState(Date.now());
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [chart, setChart] = useState<AgentChart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const isTrader = detail?.agent.role === "TRADER";

  useEffect(() => { const timer = window.setInterval(() => setQuoteNow(Date.now()), 5_000); return () => window.clearInterval(timer); }, []);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setChart(null);
    setError(null);
    setChartError(null);
    api
      .agent(agentId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "could not load agent"));
    return () => {
      cancelled = true;
    };
  }, [agentId, retryToken]);

  useEffect(() => {
    const symbol = detail?.agent.role === "TRADER" ? detail.agent.symbol : undefined;
    if (!symbol) return;
    let cancelled = false;
    const loadChart = () => api.agentChart(agentId, symbol)
      .then((next) => {
        if (cancelled) return;
        setChart(next);
        setChartError(null);
      })
      // Bounded GET keeps a backend stall visible; keep previous chart but label update failure.
      .catch((e) => { if (!cancelled) setChartError(e instanceof Error ? e.message : "could not update chart"); });
    void loadChart();
    const timer = window.setInterval(() => void loadChart(), 30_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [agentId, detail?.agent.symbol]);

  return (
    <Panel label="agent PC" busy={!detail && !error} onClose={onClose}>
      {error && (
        <p className="panel-error" role="alert">
          {error}{" "}
          <button type="button" className="panel-link-button" onClick={() => setRetryToken((t) => t + 1)}>
            retry
          </button>
        </p>
      )}
      {!detail && !error && <p>loading…</p>}
      {detail && (
        <>
          <b className="panel-title">{detail.agent.name}</b>
          <p>
            {detail.agent.role === "TRADER" ? "Trader" : detail.agent.role === "SUPPORT" ? "Support · no execution" : "Role unavailable · trading data hidden"}
            {detail.agent.role === "TRADER" && <> · {detail.agent.symbol || detail.agent.specialty} · session P&amp;L {detail.agent.sessionPnl}</>}
            {detail.agent.role === "SUPPORT" && <> · {detail.agent.specialty} · no trading budget, positions, or orders</>}
            {detail.agent.role !== "TRADER" && detail.agent.role !== "SUPPORT" && <> · {detail.agent.specialty}</>}
            {" · state "}{detail.agent.state.toLowerCase()}
          </p>
          {isTrader && (() => {
            const quote = (detail.agent.symbol ? marketPrices[detail.agent.symbol] : undefined) ?? chart?.marketPrice;
            const state = quoteDisplayState(quote ?? undefined, mode, quoteNow);
            const age = quoteAgeSeconds(quote ?? undefined, mode, quoteNow);
            return <section className="quote-detail" aria-label="backend market quote">
              <b>Market quote · {quote?.displaySymbol ?? detail.agent.symbol ?? detail.agent.specialty}</b>
              {quote?.price != null ? <p>{quote.price}{quote.change != null && ` · change ${quote.change}`}</p> : <p>Quote unavailable from backend.</p>}
              <small>{quote ? `${state} · ${quote.source} · ${quote.time ? new Date(quote.time).toLocaleString() : "time unavailable"}${age == null ? "" : ` · ${age}s old`}` : "Source, time, and freshness unavailable."}</small>
            </section>;
          })()}
          <p>
            <small>last decision: </small>
            {lastDecisionText(detail.lastDecision)}
          </p>
          {detail.agent.noteRef && onOpenNote && (
            <button type="button" className="panel-link-button" onClick={() => onOpenNote(detail.agent.noteRef, isRookie(detail.agent) ? "Rookie research" : "Vault note")}>
              {isRookie(detail.agent) ? "open rookie research" : "open vault note"}
            </button>
          )}
          <AgentResearchAction agentId={agentId} agentName={detail.agent.name} mode={mode} onOpenNote={onOpenNote} />
          {isTrader && <section>
            <b>budget</b>
            <p>
              {detail.budget
                ? `limit ${detail.budget.limit} · balance ${detail.budget.balance} · max loss ${detail.budget.maxLoss ?? "–"}`
                : "Trading budget unavailable from backend."}
            </p>
          </section>}
          {isTrader && <section>
            <b>promotion criteria</b>
            <ul aria-label="promotion criteria checklist">
              {detail.criteria.map((c) => (
                <li key={c.code}>
                  <strong>{c.met ? "met" : "pending"}</strong> · {c.label}: {c.current} / {c.required}
                </li>
              ))}
            </ul>
          </section>}
          <section>
            <b>state history</b>
            <ul>
              {detail.stateHistory.slice(-10).reverse().map((entry, index) => (
                <li key={`${entry.time}-${index}`}>
                  {entry.from.toLowerCase()} → {entry.to.toLowerCase()} · {entry.reasonCode}: {entry.reason}
                  {entry.causeEventId && <small> · event {entry.causeEventId}</small>}
                </li>
              ))}
              {detail.stateHistory.length === 0 && <li>no state changes yet</li>}
            </ul>
          </section>
          {isTrader && <section>
            <b>orders</b>
            <ul>
              {detail.orders.slice(0, 10).map((o) => (
                <li key={o.orderId}>
                  {o.side} {o.volume} {o.symbol} — {o.status.toLowerCase()} · fees {o.fees}
                </li>
              ))}
              {detail.orders.length === 0 && <li>none yet</li>}
            </ul>
          </section>}
          {isTrader && <section>
            <b>chart</b>
            {!chart && !chartError && detail.agent.symbol && <p>loading…</p>}
            {chartError && (
              <p className="panel-error" role="alert">
                {chartError}{" "}
                <button type="button" className="panel-link-button" onClick={() => setRetryToken((t) => t + 1)}>
                  retry
                </button>
              </p>
            )}
            {chart && (() => {
              const fills = chart.fills.map(normalizeFill);
              const lastBar = chart.bars.at(-1);
              const chartQuote = chart.marketPrice ?? (detail.agent.symbol ? marketPrices[detail.agent.symbol] : undefined);
              const chartState = chartQuote
                ? quoteDisplayState(chartQuote, mode, quoteNow)
                : mode === "REPLAY" && lastBar?.feed === "REPLAY" ? "REPLAY" : "UNAVAILABLE";
              const quoteTime = chartQuote?.time && Number.isFinite(Date.parse(chartQuote.time))
                ? new Date(chartQuote.time).toLocaleString()
                : "time unavailable";
              return (
                <>
                  <figure className="market-chart">
                    <figcaption className="market-quote-readout">
                      Backend chart · {chartState} · source {chartQuote?.source ?? "unavailable"} · quote time {quoteTime}
                    </figcaption>
                    <PriceChart bars={chart.bars} />
                  </figure>
                  <p className="market-quote-readout">
                    {lastBar
                      ? `Last closed bar · ${detail.agent.symbol} ${lastBar.close} · ${lastBar.feed ?? "source unknown"} · bar time ${Number.isFinite(Date.parse(lastBar.time)) ? new Date(lastBar.time).toLocaleString() : "time unavailable"} · ${chartQuote ? "current quote shown above" : "exact current quote unavailable"}`
                      : `No price bars available for ${detail.agent.symbol}; current quote unavailable.`}
                  </p>
                  <p className="panel-sparkline">
                    {chart.bars.length === 0 ? "no bars yet" : chart.bars.slice(-20).map((b) => b.close).join(" → ")}
                  </p>
                  <b>execution cost</b>
                  <ul>
                    {fills.slice(-10).map((f) => (
                      <li key={f.id}>
                        {f.volume} @ {f.price} — fee {f.fee}
                      </li>
                    ))}
                    {fills.length === 0 && <li>no fills yet</li>}
                  </ul>
                  <p>
                    <small>total fees: {totalFees(fills).toFixed(2)}</small>
                  </p>
                </>
              );
            })()}
            {detail.agent.symbol && <TradingViewChart symbol={detail.agent.symbol} />}
          </section>}
        </>
      )}
    </Panel>
  );
}
