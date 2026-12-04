import { useOfficeStore } from "../store/officeStore";

const stamp = (value?: string | null) => value ? new Date(value).toLocaleString() : "unavailable";

/** Factual snapshot report. Print is user-initiated; browser offers Save as PDF. */
export function ReportPanel({ onClose }: { onClose: () => void }) {
  const mode = useOfficeStore((s) => s.mode);
  const replay = useOfficeStore((s) => s.replay);
  const prices = useOfficeStore((s) => s.marketPrices);
  const news = useOfficeStore((s) => s.news);
  const newsFeed = useOfficeStore((s) => s.newsFeed);
  const agents = useOfficeStore((s) => s.agents);
  const budgets = useOfficeStore((s) => s.budgets);
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const reports = Object.values(agents);
  const interval = replay ? `${stamp(replay.startTime)} — ${stamp(replay.simTime)}` : "snapshot coverage unavailable";
  return <section className="panel report-panel" role="dialog" aria-modal="true" aria-labelledby="report-title">
    <header><div><p className="eyebrow">FACTUAL BACKEND SNAPSHOT</p><h2 id="report-title">Session report</h2></div><button onClick={onClose}>close</button></header>
    <p>Mode: {mode} · Coverage: {interval}</p>
    <h3>Market source and freshness</h3>
    {Object.values(prices).length ? <ul>{Object.values(prices).map((q) => <li key={q.symbol}>{q.displaySymbol ?? q.symbol}: {q.price ?? "—"} · {q.source} · {q.feed}/{q.freshness} · {stamp(q.time)}{q.ageSeconds != null ? ` · ${q.ageSeconds}s old` : ""}</li>)}</ul> : <p>Backend quotes unavailable.</p>}
    <h3>News</h3><p>Feed: {newsFeed?.status ?? "unavailable"} · checked {stamp(newsFeed?.checkedAt)}</p>
    {news.length ? <ul>{news.map((n) => <li key={n.newsId}>{n.headline} — {n.source} · {stamp(n.publishedAt)} · {n.feed}</li>)}</ul> : <p>No backend news in this snapshot.</p>}
    <h3>Agents</h3><ul>{reports.map((a) => {
      const budget = a.role === "TRADER" ? budgets[a.agentId] : undefined;
      return <li key={a.agentId}>{a.name} ({a.role ?? "role unavailable"}) · {a.activity} · {a.state} · result {a.sessionPnl}{a.role === "SUPPORT" ? " · support role; no trading budget" : budget ? ` · cap ${budget.effectiveLimit} · max loss ${budget.maxLoss ?? "unavailable"} · loss used ${budget.lossUsed} · margin used ${budget.marginUsed}` : a.role === "TRADER" ? " · trader risk snapshot unavailable" : " · budget hidden until role is known"}</li>;
    })}</ul>
    <h3>Lead strategy rollout</h3><p>Backend pass/share status unavailable in current snapshot contract. Hypotheses received: {Object.keys(hypotheses).length}.</p>
    <footer><button type="button" onClick={() => window.print()}>Print / save PDF…</button><button type="button" onClick={onClose}>Done</button></footer>
  </section>;
}
