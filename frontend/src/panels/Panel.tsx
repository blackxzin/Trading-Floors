import { useEffect, useRef, type ReactNode } from "react";

// Shared dialog behavior for PC/TV/board panels (Deve front end 2's review of fe80bde): moves
// focus in on open, Escape closes, and focus returns to whatever opened the panel on close.
export function Panel({
  label,
  busy,
  className,
  onClose,
  children,
}: {
  label: string;
  busy?: boolean;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      // Focus trap: Tab/Shift+Tab cycles within the panel instead of escaping to the HUD behind it.
      const focusable = Array.from(
        ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className={`panel glass${className ? ` ${className}` : ""}`} ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} aria-busy={busy}>
      <button type="button" className="panel-close" aria-label="close" onClick={onClose}>
        ✕
      </button>
      {children}
    </div>
  );
}
