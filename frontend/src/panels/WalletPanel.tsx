import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";

// Phase 2 (Boss): the global demo-account view across the shared US$1,800 wallet — equity,
// aggregate exposure, global limit, round, and each agent's allocation (round cap, effective
// limit while CAUTIOUS/REVIEW, used margin, max loss, loss used, approved-round streak). All
// backend data per contract v1.2 section 8; no client-computed numbers.
export function WalletPanel({ onOpenPc, onClose }: { onOpenPc: (agentId: string) => void; onClose: () => void }) {
  const account = useOfficeStore((s) => s.account);
  const round = useOfficeStore((s) => s.round);
  const budgets = useOfficeStore((s) => s.budgets);
  const agents = useOfficeStore((s) => s.agents);
  const lastBudgetChange = useOfficeStore((s) => s.lastBudgetChange);

  const rows = Object.values(budgets)
    .map((b) => ({ budget: b, agent: agents[b.agentId] }))
    .filter((r) => r.agent)
    .sort((a, b) => a.agent!.name.localeCompare(b.agent!.name));

  return (
    <Panel label="wallet" onClose={onClose}>
      <b className="panel-title">Demo wallet</b>
      {!account && <p>loading…</p>}
      {account && (
        <section>
          <b>global account</b>
          <p>
            equity {account.equity} · balance {account.balance} · free margin {account.freeMargin}
          </p>
          <p>
            global limit {account.globalLimit} · allocated {account.allocatedLimits} · aggregate exposure{" "}
            {account.aggregateExposure}
          </p>
          {round && (
            <p>
              <small>
                round {round.index} · {round.status.toLowerCase()}
              </small>
            </p>
          )}
        </section>
      )}
      <section>
        <b>global allocation</b>
        <ul className="panel-list">
          {account?.allocations.map((a) => (
            <li key={a.agentId} className="agent-list-item">
              <span>
                {agents[a.agentId]?.name ?? a.agentId} · limit {a.limit} · margin used {a.marginUsed} · exposure{" "}
                {a.exposure}
              </span>
            </li>
          ))}
          {(!account || account.allocations.length === 0) && <li>no allocations yet</li>}
        </ul>
      </section>
      <section>
        <b>per-agent round budget</b>
        <ul className="panel-list">
          {rows.map(({ budget, agent }) => {
            const cause = lastBudgetChange[budget.agentId];
            return (
              <li key={budget.agentId} className="agent-list-item">
                <span>
                  {agent!.name} · round cap {budget.limit}
                  {budget.effectiveLimit !== budget.limit && ` (effective ${budget.effectiveLimit})`} · balance{" "}
                  {budget.balance} · used margin {budget.marginUsed} · max loss {budget.maxLoss ?? "–"} · loss used{" "}
                  {budget.lossUsed} · streak {budget.approvedStreak}
                  {budget.nextLimit && ` · next cap ${budget.nextLimit}`}
                  {cause && (
                    <small className="panel-sparkline">
                      {" "}
                      · last change: {cause.previousLimit} → {budget.limit} ({cause.reasonCode.toLowerCase()}
                      {cause.reason ? `: ${cause.reason}` : ""})
                    </small>
                  )}
                </span>
                <button type="button" onClick={() => onOpenPc(budget.agentId)}>
                  open PC
                </button>
              </li>
            );
          })}
          {rows.length === 0 && <li>no budgets yet</li>}
        </ul>
      </section>
    </Panel>
  );
}
