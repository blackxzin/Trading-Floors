import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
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

// Clicking an agent's monitor: asset, session P&L, state and last-decision reason at minimum
// (Boss's Phase 1 ask), plus budget/goals/criteria/orders/chart data the contract already exposes
// in one GET /agents/{id} (section 5). All backend text rendered with textContent-equivalent JSX,
// never dangerouslySetInnerHTML.
export function PcPanel({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [chart, setChart] = useState<AgentChart | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setChart(null);
    setError(null);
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
          .catch(() => {}); // chart/fills are a nice-to-have on top of the agent summary above
      })
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "could not load agent"));
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  return (
    <Panel label="agent PC" busy={!detail && !error} onClose={onClose}>
      {error && (
        <p className="panel-error" role="alert">
          {error}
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
          <section>
            <b>budget</b>
            <p>
              limit {detail.budget.limit} · balance {detail.budget.balance} · max loss {detail.budget.maxLoss}
            </p>
          </section>
          <section>
            <b>promotion criteria</b>
            <ul>
              {detail.criteria.map((c) => (
                <li key={c.code}>
                  {c.met ? "✓" : "—"} {c.label}: {c.current} / {c.required}
                </li>
              ))}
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
            {!chart && detail.agent.symbol && <p>loading…</p>}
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
