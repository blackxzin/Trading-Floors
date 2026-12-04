import { DirectorOffice } from "./DirectorOffice";

export interface DirectorSuiteProps {
  /** World-space floor height for this private office corner. */
  y: number;
  /** Opens the host app's Director workstation panel when its PC is clicked. */
  onOpenDirector?: () => void;
  /** Mirrors the presentation-only seated pose at the workstation. */
  seated?: boolean;
}

/** Standalone rooftop Director office corner. No camera, account, risk, or order changes. */
export function DirectorSuite({ y, onOpenDirector, seated = false }: DirectorSuiteProps) {
  return (
    <DirectorOffice
      position={[2.6, y, 1.75]}
      onOpenPc={onOpenDirector}
      seated={seated}
    />
  );
}
