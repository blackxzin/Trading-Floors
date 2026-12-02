import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";

// Phase 2 (Boss): the global demo-account view across the shared US$1,800 wallet — equity,
// aggregate exposure, global limit — plus the per-agent allocation (round cap, used margin, max
// loss) that the global limit is split into. All backend data already in the Phase 1 contract
// (Account/Budget, section 5); no client-computed numbers.
export function WalletPanel({ onOpenPc, onClose }: { onOpenPc: (agentId: string) => void; onClose: () => void }) {
  const account = useOfficeStore((s) => s.account);
  const budgets = useOfficeStore((s) => s.budgets);
  const agents = useOfficeStore((s) => s.agents);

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
        </section>
      )}
      <section>
        <b>per-agent allocation</b>
        <ul className="panel-list">
          {rows.map(({ budget, agent }) => (
            <li key={budget.agentId} className="agent-list-item">
              <span>
                {agent!.name} · round cap {budget.limit} · balance {budget.balance} · used margin {budget.marginUsed} ·
                max loss {budget.maxLoss}
                {budget.nextLimit && ` · next cap ${budget.nextLimit}`}
              </span>
              <button type="button" onClick={() => onOpenPc(budget.agentId)}>
                open PC
              </button>
            </li>
          ))}
          {rows.length === 0 && <li>no budgets yet</li>}
        </ul>
      </section>
    </Panel>
  );
}
