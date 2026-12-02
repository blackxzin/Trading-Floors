import { useEffect, useRef } from "react";

// Tracks currently-held keys for the first-person WASD movement (PROMPT.md: "primeira pessoa com
// teclado e mouse"). A ref, not state, so useFrame can read it every frame without re-rendering.
export function useKeyboard() {
  const keys = useRef<Set<string>>(new Set());
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current.add(e.code);
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
  return keys;
}
