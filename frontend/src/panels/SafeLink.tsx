import type { ReactNode } from "react";

// Backend text (news url, note links) is untrusted (docs/CONTRATO-EVENTOS.md section 7): render
// it as plain text unless it's genuinely http(s), and never as raw HTML. Cyber's Phase 1 rule.
export function SafeLink({ href, children }: { href?: string; children: ReactNode }) {
  if (href && /^https?:\/\//i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return <span>{children}</span>;
}
