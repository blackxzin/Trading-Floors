import { useState } from "react";
import { api } from "../api/client";
import { useOfficeStore } from "../store/officeStore";

// Phase 3 (Boss, "minimum safe live path"): a live-mode badge (LIVE DEMO / REPLAY), broker
// status (bridge up, account demo, reconciled, paused), and a global-pause kill switch with a
// confirm step before either pausing or resuming. No new backend field needed for the badge: a
// connected non-SIMULATOR broker (EXNESS_DEMO/BINANCE_TESTNET, already in the Phase 1 contract)
// means real orders can go out, so that alone is "live".
export function LiveStatusBar() {
  const brokers = useOfficeStore((s) => s.brokers);
  const globalPause = useOfficeStore((s) => s.globalPause);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveBroker = brokers.find((b) => b.broker !== "SIMULATOR");
  const isLive = Boolean(liveBroker?.connected);
  const primary = liveBroker ?? brokers[0];

  const paused = globalPause?.paused ?? false;

  async function togglePause() {
    const confirmed = window.confirm(
      paused ? "Resume trading? New orders will be allowed again." : "Pause trading globally? No new orders will be sent.",
    );
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      if (paused) await api.tradingResume("manual resume (HUD)");
      else await api.tradingPause("manual pause (HUD)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="live-status glass" role="group" aria-label="live status">
      <span className={`live-badge ${isLive ? "live-badge-live" : "live-badge-replay"}`}>
        {isLive ? "LIVE DEMO" : "REPLAY"}
      </span>
      {primary && (
        <span className="live-broker">
          {primary.broker.toLowerCase()} · {primary.connected ? "bridge up" : "bridge down"} ·{" "}
          {primary.accountMode.toLowerCase()} · {primary.stateCertain ? "reconciled" : "unreconciled"} ·{" "}
          {primary.acceptingOrders ? "accepting orders" : "orders blocked"}
        </span>
      )}
      <button type="button" disabled={busy} aria-pressed={paused} onClick={togglePause}>
        {paused ? "resume trading" : "pause trading"}
      </button>
      {error && (
        <span className="panel-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
