import { useOfficeStore } from "../store/officeStore";
import { SafeLink } from "./SafeLink";

const REF_KINDS = new Set(["NEWS", "CHART", "ORDER", "HYPOTHESIS", "BACKTEST", "NOTE", "CALL"]);

export function EvidenceRef({
  value,
  onOpenNote,
  onOpenCall,
  onOpenBoard,
}: {
  value: unknown;
  onOpenNote?: (noteRef: string) => void;
  onOpenCall?: (callId: string) => void;
  onOpenBoard?: () => void;
}) {
  const news = useOfficeStore((s) => s.news);
  const hypotheses = useOfficeStore((s) => s.hypotheses);
  const calls = useOfficeStore((s) => s.calls);
  if (!value || typeof value !== "object") return <span>unknown evidence</span>;
  const ref = value as { kind?: unknown; id?: unknown };
  if (typeof ref.kind !== "string" || !REF_KINDS.has(ref.kind) || typeof ref.id !== "string" || !ref.id) {
    return <span>unknown evidence</span>;
  }
  const refId = ref.id;

  if (ref.kind === "NEWS") {
    const item = news.find((entry) => entry.newsId === refId);
    return item ? <SafeLink href={item.url}>{item.headline}</SafeLink> : <span>NEWS · {refId}</span>;
  }
  if (ref.kind === "HYPOTHESIS") {
    const item = hypotheses[refId];
    return item && onOpenBoard ? (
      <button type="button" className="panel-link-button" onClick={onOpenBoard}>
        Hypothesis: {item.title}
      </button>
    ) : <span>HYPOTHESIS · {item?.title ?? ref.id}</span>;
  }
  if (ref.kind === "CALL") {
    const item = calls[refId];
    return item && onOpenCall ? (
      <button type="button" className="panel-link-button" onClick={() => onOpenCall(item.callId)}>
        Call · {item.callId}
      </button>
    ) : <span>CALL · {refId}</span>;
  }
  if (ref.kind === "NOTE") {
    return onOpenNote ? (
      <button type="button" className="panel-link-button" onClick={() => onOpenNote(refId)}>
        Open vault note
      </button>
    ) : <span>NOTE · {refId}</span>;
  }
  // Other reference kinds stay literal until the UI has a matching, locally-resolved resource.
  // IDs and message text are never used to construct URLs.
  return <span>{ref.kind} · {refId}</span>;
}
