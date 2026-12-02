import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import type { AgentDetail } from "../api/types";

function lastDecisionText(d: AgentDetail["lastDecision"]): string {
  if (!d) return "none yet";
  return typeof d === "string" ? d : d.reason;
}

// Clicking an agent's monitor: asset, session P&L, state and last-decision reason at minimum
// (Boss's Phase 1 ask), plus budget/goals/criteria/orders/chart data the contract already exposes
// in one GET /agents/{id} (section 5). All backend text rendered with textContent-equivalent JSX,
// never dangerouslySetInnerHTML.
export function PcPanel({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
    api
      .agent(agentId)
      .then((d) => !cancelled && setDetail(d))
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "could not load agent"));
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  return (
    <div className="panel glass" role="dialog" aria-label="agent PC" aria-busy={!detail && !error}>
      <button type="button" className="panel-close" aria-label="close" onClick={onClose}>
        ✕
      </button>
      {error && <p className="panel-error">{error}</p>}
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
                  {o.side} {o.volume} {o.symbol} — {o.status.toLowerCase()}
                </li>
              ))}
              {detail.orders.length === 0 && <li>none yet</li>}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
