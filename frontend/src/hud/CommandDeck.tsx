import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { Mt5MonitorSnapshot } from "../api/types";
import { useOfficeStore } from "../store/officeStore";

const money = (value: string | undefined) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}$${n.toFixed(2)}`;
};
const SUPPORTED_SYMBOLS = [
  { key: "BTCUSD", label: "BTCUSDm" }, { key: "XAUUSD", label: "XAUUSDm" },
  { key: "EURUSD", label: "EURUSDm" }, { key: "US500", label: "US500m" },
];

export function CommandDeck() {
  const [mt5Monitor, setMt5Monitor] = useState<Mt5MonitorSnapshot | null>(null);
  const agentRoster = useOfficeStore((s) => s.agents);
  const agents = useMemo(() => Object.values(agentRoster), [agentRoster]);
  const account = useOfficeStore((s) => s.account);
  const brokers = useOfficeStore((s) => s.brokers);
  const marketPrices = useOfficeStore((s) => s.marketPrices);
  const globalPause = useOfficeStore((s) => s.globalPause);
  const haltReason = useOfficeStore((s) => s.haltReason);
  const mode = useOfficeStore((s) => s.mode);
  const tournament = useOfficeStore((s) => s.tournament);

  useEffect(() => {
    let mounted = true;
    const refresh = () => void api.mt5Monitor().then((view) => {
      if (mounted) setMt5Monitor(view);
    }).catch(() => {
      if (mounted) setMt5Monitor(null);
    });
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  const labAgents = useMemo(
    () => agents.filter((agent) => agent.floor === "LAB").sort((a, b) => Number(b.sessionPnl) - Number(a.sessionPnl)),
    [agents],
  );
  const demoBroker = brokers.find((broker) => broker.broker === "EXNESS_DEMO") ?? brokers.find((broker) => broker.broker !== "SIMULATOR");
  const gate = globalPause?.paused || haltReason || (mode === "LIVE" && (!demoBroker?.acceptingOrders || demoBroker.accountMode !== "DEMO"))
    ? "orders blocked"
    : mode === "LIVE" ? "within backend rules" : "replay · no live orders";

  return (
    <aside className="command-deck glass" aria-label="director command overview">
      <header className="command-deck-header">
        <div><span className="command-kicker">TRADING FLOORS</span><h1>Director desk</h1></div>
        <span className={`command-mode ${mode === "LIVE" ? "is-live" : ""}`}>{mode === "LIVE" ? "LIVE DEMO" : "REPLAY"}</span>
      </header>

      <div className="command-roles">
        <section className="command-role">
          <span className="role-mark role-director">D</span>
          <div><b>Director</b><small>you · office control</small></div>
        </section>
        <section className="command-role">
          <span className={`role-mark ${gate === "orders blocked" ? "role-blocked" : "role-gate"}`}>C</span>
          <div><b>Risk gate</b><small>{haltReason || gate}</small></div>
          <i className={`status-dot ${gate === "orders blocked" ? "dot-blocked" : "dot-ok"}`} aria-label={gate} />
        </section>
        <section className="command-role">
          <span className="role-mark role-operator">A</span>
          <div><b>Arthur <em>demo operator</em></b><small>{mode !== "LIVE" ? "internal simulator · virtual only" : demoBroker ? `${demoBroker.broker.replaceAll("_", " ")} · ${demoBroker.connected ? "bridge up" : "bridge down"} · ${demoBroker.accountMode.toLowerCase()}` : "no broker reported"}</small></div>
        </section>
      </div>

      <div className="command-metrics" aria-label="demo account summary">
        <div><span>{mode === "LIVE" ? "Demo equity" : "Simulator equity"}</span><b>{account ? `$${Number(account.equity).toFixed(2)}` : "—"}</b></div>
        <div><span>Global allocation</span><b>{account ? `$${account.allocatedLimits} / $${account.globalLimit}` : "—"}</b></div>
        <div><span>Safety gate</span><b className={gate === "orders blocked" ? "text-blocked" : "text-safe"}>{gate}</b></div>
      </div>

      {mode !== "LIVE" && <section className="mt5-monitor" aria-label="MT5 account read-only monitor">
        <div className="arena-heading"><b>MT5 account · read only</b><span>{mt5Monitor?.status ?? "CHECKING"}</span></div>
        {mt5Monitor?.status === "CURRENT" ? <div className="mt5-monitor-values">
          <div><span>Balance</span><b>{mt5Monitor.currency} {Number(mt5Monitor.balance).toFixed(2)}</b></div>
          <div><span>Equity</span><b>{mt5Monitor.currency} {Number(mt5Monitor.equity).toFixed(2)}</b></div>
          <small>{mt5Monitor.openPositions} open positions · updated {mt5Monitor.ageSeconds}s ago</small>
        </div> : <p>{mt5Monitor?.message ?? "MT5 monitor unavailable; no account value shown."}</p>}
      </section>}

      <section className="instrument-coverage" aria-label="backend agent coverage by instrument">
        <div className="arena-heading"><b>Exness demo roster</b><span>3 agents / symbol</span></div>
        <div className="instrument-grid">{SUPPORTED_SYMBOLS.map(({ key, label }) => {
          const count = agents.filter((agent) => agent.symbol === key).length;
          const quote = marketPrices[key];
          return <div key={key}><b>{quote?.displaySymbol ?? label}</b><span>{count}/3 agents</span><small>{quote?.freshness ?? "QUOTE UNAVAILABLE"}</small></div>;
        })}</div>
      </section>

      <section className="arena-summary" aria-label="laboratory standings">
        <div className="arena-heading"><div><span className="command-kicker">SIMULATION LEAGUE</span><b>Open-source arena</b></div><span>{tournament ? `${tournament.participantCount} / ${tournament.targetParticipants}` : `${labAgents.length} / 12`}</span></div>
        <p>Backend market feed · virtual capital · promotions stay backend-controlled</p>
        {labAgents.length ? (
          <ol>{labAgents.slice(0, 3).map((agent, index) => (
            <li key={agent.agentId}><span className="rank-number">0{index + 1}</span><span className="rank-name">{agent.name}<small>{agent.specialty.toLowerCase()} · {agent.state.toLowerCase()}</small></span><b className={Number(agent.sessionPnl) >= 0 ? "text-safe" : "text-blocked"}>{money(agent.sessionPnl)}</b></li>
          ))}</ol>
        ) : <div className="arena-empty">Waiting for backend roster</div>}
        <footer><span>{labAgents.length} actual Lab agents</span><span>Promotions by backend</span></footer>
      </section>
      <div className="max-note"><span aria-hidden="true">🐾</span> Max is on patrol <small>snack budget: biscuits</small></div>
    </aside>
  );
}
