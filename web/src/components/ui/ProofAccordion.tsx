/**
 * Accessible disclosure accordion where the heading wraps the `<button>` trigger
 * instead of nesting headings inside `<details>`/`<summary>` (preserving heading
 * semantics across all screen readers).
 */

import { useId, useState, type ReactNode } from "react";

interface ProofAccordionProps {
  title: string;
  headingLevel?: 2 | 3;
  badges?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * Collapsible proof card with ARIA `aria-expanded` / `aria-controls` state.
 */
export function ProofAccordion({
  title,
  headingLevel = 3,
  badges,
  defaultOpen = false,
  children,
}: ProofAccordionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const panelId = useId();
  const HeadingTag = headingLevel === 2 ? "h2" : "h3";

  return (
    <article className="card proof-accordion" data-open={isOpen ? "true" : "false"}>
      <div className="proof-accordion-header">
        {badges && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
            {badges}
          </div>
        )}
        <HeadingTag style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>
          <button
            type="button"
            className="proof-accordion-trigger"
            aria-expanded={isOpen}
            aria-controls={panelId}
            onClick={() => setIsOpen((prev) => !prev)}
          >
            <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>{title}</span>
            <span className="proof-accordion-chevron" aria-hidden="true">
              ▾
            </span>
          </button>
        </HeadingTag>
      </div>

      <div id={panelId} className="proof-accordion-body" hidden={!isOpen}>
        {children}
      </div>
    </article>
  );
}
