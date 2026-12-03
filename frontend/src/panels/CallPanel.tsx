import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Call, Ref } from "../api/types";
import { useOfficeStore } from "../store/officeStore";
import { Panel } from "./Panel";
import { SafeLink } from "./SafeLink";

const REF_KINDS = new Set(["NEWS", "CHART", "ORDER", "HYPOTHESIS", "BACKTEST", "NOTE", "CALL"]);

function validRef(value: unknown): value is Ref {
  if (!value || typeof value !== "object") return false;
  const ref = value as { kind?: unknown; id?: unknown };
  return typeof ref.kind === "string" && REF_KINDS.has(ref.kind) && typeof ref.id === "string";
}

function RefView({ value, onOpenCall }: { value: unknown; onOpenCall?: (id: string) => void }) {
  const news = useOfficeStore((s) => s.news);
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const calls = useOfficeStore((s) => s.calls);
  if (!validRef(value)) return <span>unknown reference</span>;
  const ref = value;
  if (ref.kind === "NEWS") {
    const item = news.find((n) => n.newsId === ref.id);
    if (!item) return <span>NEWS · {ref.id}</span>;
    return <span className="call-news-ref"><SafeLink href={item.url}>{item.headline}</SafeLink>{item.summary && <small>{item.summary}</small>}<small>{item.source} · {item.feed.toLowerCase()} · {new Date(item.publishedAt).toLocaleString()}</small></span>;
  }
  if (ref.kind === "HYPOTHESIS") {
    const item = hypotheses[ref.id];
    return <span>{item ? item.title : `HYPOTHESIS · ${ref.id}`}</span>;
  }
  if (ref.kind === "CALL") {
    const item = calls[ref.id];
    if (item && onOpenCall) return <button type="button" onClick={() => onOpenCall(item.callId)}>Open related call</button>;
  }
  return <span>{ref.kind} · {ref.id}</span>;
}

function CallContent({ call, onOpenCall }: { call: Call; onOpenCall?: (id: string) => void }) {
  const agents = useOfficeStore((s) => s.agents);
  const nameFor = (value: unknown): string => {
    if (typeof value !== "string" || value.length === 0) return "Unknown agent";
    return agents[value]?.name || value;
  };
  const lines = Array.isArray(call.lines)
    ? call.lines.filter((line): line is { agentId: string; text: string } =>
        Boolean(line) && typeof line.agentId === "string" && typeof line.text === "string")
    : [];
  const participants = Array.isArray(call.toAgentIds) ? call.toAgentIds.filter((id): id is string => typeof id === "string") : [];
  const refs = Array.isArray(call.outcomeRefs) ? call.outcomeRefs : [];
  const summary = typeof call.summary === "string" ? call.summary.slice(0, 20_000) : null;
  return (
    <>
      <b className="panel-title">Call</b>
      <p>From {nameFor(call.fromAgentId)} · {call.fromPhone === "LOUNGE" ? "lounge phone" : "desk phone"}</p>
      <p>To {participants.map(nameFor).join(", ") || "unknown participant"}</p>
      <p>Topic: <RefView value={call.topic} onOpenCall={onOpenCall} /></p>
      {!call.endedAt && <p role="status">Call in progress</p>}
      {summary != null && <section><b>Summary</b><p className="call-text"><bdi>{summary}</bdi></p></section>}
      {lines.length > 0 && <section><b>Transcript</b><ol className="call-lines">{lines.slice(0, 200).map((line, i) => (
        <li key={`${line.agentId}-${i}`}><bdi>{nameFor(line.agentId)}: {line.text.slice(0, 5_000)}</bdi></li>
      ))}</ol></section>}
      {refs.length > 0 && <section><b>Evidence</b><ul>{refs.map((ref, i) => <li key={`${validRef(ref) ? ref.kind : "unknown"}-${i}`}><RefView value={ref} onOpenCall={onOpenCall} /></li>)}</ul></section>}
      {!summary && lines.length === 0 && call.endedAt && <p>No transcript available.</p>}
    </>
  );
}

export function CallPanel({ callId, onOpenCall, onClose }: { callId?: string; onOpenCall?: (id: string) => void; onClose: () => void }) {
  const stored = useOfficeStore((s) => callId ? s.calls[callId] : undefined);
  const [loaded, setLoaded] = useState<Call | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setError(null);
    if (!callId) return () => { cancelled = true; };
    api.call(callId).then((call) => !cancelled && setLoaded(call)).catch((e) => {
      if (!cancelled) setError(e instanceof ApiError ? e.message : "could not load call");
    });
    return () => { cancelled = true; };
  }, [callId]);

  // Prefer the live reducer record so CALL_ENDED replaces a possibly stale active response.
  const call = useMemo(() => stored || loaded, [loaded, stored]);
  return (
    <Panel label="call details" busy={Boolean(callId && !call && !error)} onClose={onClose}>
      {error && <p className="panel-error" role="alert">{error}</p>}
      {!call && !error && <p>{callId ? "loading…" : "Select a call from Calls."}</p>}
      {call && <CallContent call={call} onOpenCall={onOpenCall} />}
    </Panel>
  );
}
