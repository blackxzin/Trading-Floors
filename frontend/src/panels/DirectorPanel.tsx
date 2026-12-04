import { useMemo } from "react";
import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";
import { AgentResearchAction } from "./AgentResearchAction";

const FLOOR_LABEL: Record<string, string> = {
  LAB: "Laboratório",
  SIM_DESK: "Simulada",
  EXNESS_DEMO: "Exness Demo",
  SENIOR: "Sênior",
};

export function DirectorPanel({ onClose, onOpenPc, onOpenNote }: { onClose: () => void; onOpenPc: (agentId: string) => void; onOpenNote?: (noteRef: string, title: string) => void }) {
  const roster = useOfficeStore((s) => s.agents);
  const portfolios = useOfficeStore((s) => s.portfolios);
  const budgets = useOfficeStore((s) => s.budgets);
  const marketPrices = useOfficeStore((s) => s.marketPrices);
  const account = useOfficeStore((s) => s.account);
  const mode = useOfficeStore((s) => s.mode);
  const agents = useMemo(() => Object.values(roster).sort((a, b) =>
    (FLOOR_LABEL[a.floor] || a.floor).localeCompare(FLOOR_LABEL[b.floor] || b.floor)
      || a.name.localeCompare(b.name)), [roster]);
  const traders = agents.filter((agent) => agent.role === "TRADER").length;
  const support = agents.filter((agent) => agent.role === "SUPPORT").length;
  const unclassified = agents.length - traders - support;
  const openPositions = Object.values(portfolios).reduce((sum, p) => sum + p.positions.length, 0);

  return (
    <Panel label="escritório do Diretor" className="director-panel" onClose={onClose}>
      <b className="panel-title">Escritório do Diretor</b>
      <p className="director-intro">Visão geral dos bots, vindo do servidor. Modo atual: <strong>{mode}</strong>.</p>
      <div className="director-summary" aria-label="resumo do escritório">
        <div><small>bots</small><b>{agents.length}</b></div>
        <div><small>traders</small><b>{traders}</b></div>
        <div><small>suporte</small><b>{support}</b></div>
        {unclassified > 0 && <div><small>papel pendente</small><b>{unclassified}</b></div>}
        <div><small>posições abertas</small><b>{openPositions}</b></div>
        <div><small>patrimônio do modo atual</small><b>{account ? `$${Number(account.equity).toFixed(2)}` : "—"}</b></div>
      </div>

      <section className="director-assistant" aria-label="conector de assistente">
        <h2>Provedor e contexto da pesquisa</h2>
        <p role="status"><strong>Indisponível na API.</strong> Resposta não informa provedor usado nem fontes de contexto enviadas.</p>
        <small>Este painel não oferece conector externo de IA. Pesquisa segue pelo backend; fallback determinístico local continua sob controle do backend. Sem credenciais, conexão externa ou ações de trading na interface.</small>
      </section>

      <section aria-label="acompanhamento dos bots">
        <h2>Equipe e resultados</h2>
        <div className="director-agent-list">
          {agents.map((agent) => {
            const portfolio = portfolios[agent.agentId];
            const isTrader = agent.role === "TRADER";
            const isSupport = agent.role === "SUPPORT";
            const roleLabel = isTrader ? "Trader" : isSupport ? "Suporte · sem execução" : "Função não definida";
            const budget = isTrader ? budgets[agent.agentId] : undefined;
            const quote = isTrader && agent.symbol ? marketPrices[agent.symbol] : undefined;
            const pnl = Number(agent.sessionPnl || 0);
            return (
              <article key={agent.agentId} className="director-agent-card">
                <header>
                  <div><strong>{agent.name}</strong><small>{roleLabel} · {FLOOR_LABEL[agent.floor] || agent.floor} · {agent.specialty}</small></div>
                  {isTrader && <strong className={pnl < 0 ? "director-negative" : "director-positive"}>{pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}</strong>}
                </header>
                <div className="director-agent-data">
                  <span>Atividade: {agent.activity}</span>
                  <span>Risco: {agent.state}</span>
                  {isTrader ? <>
                    <span>Saldo do trader: {budget ? `$${Number(budget.balance).toFixed(2)}` : "—"}</span>
                    <span>Limite: {budget ? `$${Number(budget.limit).toFixed(2)}` : "—"}</span>
                    <span>Posições: {portfolio?.positions.length ?? 0}</span>
                    <span>Preço {quote?.displaySymbol || agent.symbol || "—"}: {quote?.price ? `$${Number(quote.price).toLocaleString("en-US", { maximumFractionDigits: 5 })}` : "indisponível"} · {quote?.feed || "—"}</span>
                  </> : <span>{isSupport ? "Bot de suporte; sem carteira ou orçamento de trading." : "Dados de função incompletos; orçamento oculto."}</span>}
                </div>
                <AgentResearchAction agentId={agent.agentId} agentName={agent.name} mode={mode} onOpenNote={onOpenNote} />
                <button type="button" onClick={() => onOpenPc(agent.agentId)}>Ver PC do bot</button>
              </article>
            );
          })}
          {agents.length === 0 && <p>Carregando bots do backend…</p>}
        </div>
      </section>
    </Panel>
  );
}
