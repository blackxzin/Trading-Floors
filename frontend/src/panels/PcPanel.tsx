import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { AgentChart, AgentDetail, RawFill } from "../api/types";
import { Panel } from "./Panel";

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

function isRookie(agent: AgentDetail["agent"]): boolean {
  return agent.agentId.toLowerCase().includes("rookie") || /rookie|novato/i.test(agent.personality);
}

// Clicking an agent's monitor: asset, session P&L, state and last-decision reason at minimum
// (Boss's Phase 1 ask), plus budget/goals/criteria/orders/chart data the contract already exposes
// in one GET /agents/{id} (section 5). All backend text rendered with textContent-equivalent JSX,
// never dangerouslySetInnerHTML.
export function PcPanel({ agentId, onOpenNote, onClose }: { agentId: string; onOpenNote?: (noteRef: string, title: string) => void; onClose: () => void }) {
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [chart, setChart] = useState<AgentChart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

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
        const symbol = d.agent.symbol;
        if (!symbol) return;
        api
          .agentChart(agentId, symbol)
          .then((c) => !cancelled && setChart(c))
          // QA: the backend can hang on this endpoint (zero bytes, no error) — a bounded fetch
          // (api/client.ts) turns that into a catchable error instead of spinning forever.
          .catch((e) => !cancelled && setChartError(e instanceof Error ? e.message : "could not load chart"));
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "could not load agent"));
    return () => {
      cancelled = true;
    };
  }, [agentId, retryToken]);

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
            {detail.agent.symbol || detail.agent.specialty} · session P&amp;L {detail.agent.sessionPnl} · state{" "}
            {detail.agent.state.toLowerCase()}
          </p>
          <p>
            <small>last decision: </small>
            {lastDecisionText(detail.lastDecision)}
          </p>
          {detail.agent.noteRef && onOpenNote && (
            <button type="button" className="panel-link-button" onClick={() => onOpenNote(detail.agent.noteRef, isRookie(detail.agent) ? "Rookie research" : "Vault note")}>
              {isRookie(detail.agent) ? "open rookie research" : "open vault note"}
            </button>
          )}
          <section>
            <b>budget</b>
            <p>
              limit {detail.budget.limit} · balance {detail.budget.balance} · max loss {detail.budget.maxLoss ?? "–"}
            </p>
          </section>
          <section>
            <b>promotion criteria</b>
            <ul aria-label="promotion criteria checklist">
              {detail.criteria.map((c) => (
                <li key={c.code}>
                  <strong>{c.met ? "met" : "pending"}</strong> · {c.label}: {c.current} / {c.required}
                </li>
              ))}
            </ul>
          </section>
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
          <section>
            <b>orders</b>
            <ul>
              {detail.orders.slice(0, 10).map((o) => (
                <li key={o.orderId}>
                  {o.side} {o.volume} {o.symbol} — {o.status.toLowerCase()} · fees {o.fees}
                </li>
              ))}
              {detail.orders.length === 0 && <li>none yet</li>}
            </ul>
          </section>
          <section>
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
              return (
                <>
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
          </section>
        </>
      )}
    </Panel>
  );
}
