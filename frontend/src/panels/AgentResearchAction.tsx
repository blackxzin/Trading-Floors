import { useState } from "react";
import { api } from "../api/client";
import type { AgentResearch } from "../api/types";
import { EvidenceRef } from "./EvidenceRef";

export interface AgentResearchActionProps {
  agentId: string;
  agentName?: string;
  mode: "LIVE" | "REPLAY";
  onOpenNote?: (noteRef: string, title: string) => void;
}

/** REPLAY-only, read-only research request. Never sends orders or changes risk/configuration. */
export function AgentResearchAction({ agentId, agentName, mode, onOpenNote }: AgentResearchActionProps) {
  const [result, setResult] = useState<AgentResearch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [retryKey, setRetryKey] = useState<string | null>(null);

  async function runResearch() {
    if (mode !== "REPLAY" || pending) return;
    setPending(true);
    setError(null);
    setResult(null);
    const idempotencyKey = retryKey ?? crypto.randomUUID();
    setRetryKey(idempotencyKey);
    try {
      setResult(await api.research(agentId, idempotencyKey));
      setRetryKey(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Research request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="agent-research-action" aria-label={`agent research for ${agentName ?? agentId}`}>
      <small>Request agent: {agentName ? `${agentName} · ` : ""}{agentId}. Provider and sent context sources are unavailable in this API response.</small>
      <button type="button" className="panel-link-button" onClick={() => void runResearch()} disabled={mode !== "REPLAY" || pending}>
        {pending ? "researching…" : error ? "retry research" : "research"}
      </button>
      {mode === "LIVE" && <small role="status">Research only runs in REPLAY.</small>}
      {error && <p className="panel-error" role="alert">Research unavailable: {error}</p>}
      {result && (
        <article className="agent-research-result" aria-label="research result">
          <h3>{result.title}</h3>
          <p>{result.text}</p>
          {result.refs.length > 0 && (
            <ul aria-label="research references">
              {result.refs.map((ref, index) => (
                <li key={`${ref.kind}:${ref.id}:${index}`}>
                  <EvidenceRef
                    value={ref}
                    onOpenNote={(noteRef) => onOpenNote?.(noteRef, "Research note")}
                  />
                </li>
              ))}
            </ul>
          )}
        </article>
      )}
    </section>
  );
}
