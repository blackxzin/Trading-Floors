import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// vitest doesn't expose `afterEach` as a global by default (no `test.globals` in
// vitest.config.ts), so @testing-library/react's automatic per-test cleanup never attaches —
// every rendered dialog piled up across tests. Wire it explicitly instead of turning on globals.
afterEach(() => cleanup());
