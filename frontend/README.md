# Trading Floors — frontend

React + TypeScript + React Three Fiber office, wired to the backend's `GET /snapshot` + WebSocket
events (`docs/CONTRATO-EVENTOS.md`). No business logic here: the backend is the source of truth.

## Run

```sh
cp .env.example .env   # set VITE_API_BASE if the backend isn't on 127.0.0.1:8791
npm install
npm run dev             # http://localhost:5173
```

`npm run build` type-checks and produces `dist/`.

## What's wired

- 4 floors (Lab, Sim desk, Exness Demo, Senior), desks/agents from the live snapshot, elevator/TV/
  sofa/board placeholders, cameras: orbit (default), first-person (WASD + mouse, click the scene to
  lock the pointer), floor select, follow-agent.
- Accessible HTML panels, independent of the 3D scene (still usable if it fails to load — see
  `src/scene/SceneErrorBoundary.tsx`): PC panel (click a monitor or an avatar), TV (headlines
  history), board (hypotheses), and always-visible replay controls (play/pause/step/speed).
- Backend text is rendered as text only; links are only ever real `http(s)` anchors
  (`src/panels/SafeLink.tsx`).

## Known contract mismatches (reported to Dev beck end, handled defensively here)

- `GET /snapshot`'s `globalPause` is a bare boolean, not `{paused, reason?}` (section 5 of the
  contract) — normalized in `src/store/officeStore.ts`.
- `GET /agents/{id}`'s `lastDecision` is a bare string or `null`, not `{reason, time} | null` —
  handled in `src/panels/PcPanel.tsx`.

## Not done yet

- No character models/animation beyond a colored capsule + activity-based target position
  (first delivery, per PROMPT.md: "animações que funcionem com modelos simples").
- Chart view (`GET /agents/{id}/chart`) isn't opened from the PC panel yet.
