import { useState } from "react";
import { api, ApiError } from "../api/client";
import { useOfficeStore } from "../store/officeStore";

const SPEEDS = [1, 2, 5, 10, 60];

// Pause/step/speed, usable while the 3D scene is still loading (rendered outside the Canvas, as
// plain HTML). Idempotency-Key is handled by api/client.ts for every POST.
export function ReplayControls() {
  const replay = useOfficeStore((s) => s.replay);
  const connected = useOfficeStore((s) => s.connected);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    try {
      setError(null);
      await action();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "command failed");
    }
  }

  return (
    <div className="replay-controls glass" role="group" aria-label="replay controls">
      <span className="replay-status" aria-live="polite">
        {replay ? `${replay.status.toLowerCase()} · ${new Date(replay.simTime).toLocaleString()} · ${replay.speed}x` : "—"}
      </span>
      <button type="button" disabled={!connected} onClick={() => run(api.replayPlay)}>
        play
      </button>
      <button type="button" disabled={!connected} onClick={() => run(api.replayPause)}>
        pause
      </button>
      <button type="button" disabled={!connected} onClick={() => run(() => api.replayStep(1))}>
        step
      </button>
      <label>
        speed
        <select
          disabled={!connected}
          value={replay?.speed ?? 1}
          onChange={(e) => run(() => api.replaySpeed(Number(e.target.value)))}
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </label>
      {error && (
        <span className="panel-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
