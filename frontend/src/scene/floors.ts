// Floor order and labels mirror docs/CONTRATO-EVENTOS.md's Floor enum (LAB=1 .. SENIOR=4).
// No backend calls here: Phase 0 scaffold only renders a placeholder layout.
export interface FloorDef {
  id: "LAB" | "SIM_DESK" | "EXNESS_DEMO" | "SENIOR";
  index: number;
  label: string;
  deskCount: number;
}

export const FLOORS: FloorDef[] = [
  { id: "LAB", index: 1, label: "Laboratório", deskCount: 4 },
  { id: "SIM_DESK", index: 2, label: "Mesa simulada", deskCount: 4 },
  { id: "EXNESS_DEMO", index: 3, label: "Mesa Exness Demo", deskCount: 4 },
  { id: "SENIOR", index: 4, label: "Mesa sênior", deskCount: 4 },
];

export const FLOOR_HEIGHT = 4;
