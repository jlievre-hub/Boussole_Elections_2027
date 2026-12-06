/**
 * Reusable sourced evidence list component rendering multiple Promise or
 * Practice claims with verbatim quotes, clickable primary & Wayback archive
 * links, and parliamentary vote attribution metadata.
 */

import type { CSSProperties } from "react";
import type { Chamber, SourcedClaim, SourceType, VoteAttribution, VoteValue } from "../../types/election";

const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  program: "Programme",
  vote: "Vote public",
  interview: "Déclaration",
  bill: "Proposition de loi",
  official_response: "Réponse officielle",
};

const CHAMBER_LABELS: Record<Chamber, string> = {
  assemblee_nationale: "Assemblée nationale",
  senat: "Sénat",
  parlement_europeen: "Parlement européen",
};

const VOTE_VALUE_LABELS: Record<VoteValue, string> = {
  for: "Pour",
  against: "Contre",
  abstain: "Abstention",
  non_voting: "Non-votant",
  absent: "Absent",
};

const VOTE_ATTRIBUTION_LABELS: Record<VoteAttribution, string> = {
  personal: "Vote personnel",
  group_majority: "Position majoritaire du groupe",
  government_sponsored: "Texte porté par le gouvernement",
};

interface ClaimListBoxProps {
  heading: string;
  accentVar: string;
  claims: SourcedClaim[];
  emptyMessage: string;
}

/**
 * Renders one column (Promises or Practices) of a candidate's sourced evidence
 * with full multi-source citations and vote badges.
 */
export function ClaimListBox({
  heading,
  accentVar,
  claims,
  emptyMessage,
}: ClaimListBoxProps) {
  return (
    <div
      style={{
        border: "var(--border-width) solid var(--border)",
        borderRadius: "var(--radius-sm)",
        padding: "0.85rem",
        backgroundColor: "var(--bg)",
        display: "flex",
        flexDirection: "column",
        gap: "0.7rem",
      }}
    >
      <span
        style={{
          fontSize: "0.75rem",
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: `var(${accentVar})`,
        }}
      >
        {heading} {claims.length > 0 ? `(${claims.length})` : ""}
      </span>

      {claims.length === 0 ? (
        <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
          {emptyMessage}
        </p>
      ) : (
        claims.map((claim, idx) => (
          <div
            key={`${claim.sourceTitle}-${claim.sourceDate}-${idx}`}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.4rem",
              paddingTop: idx > 0 ? "0.65rem" : 0,
              borderTop: idx > 0 ? "var(--border-width) solid var(--border)" : "none",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.35rem" }}>
              <span className="pill status-no-record" style={{ fontSize: "0.7rem" }}>
                {SOURCE_TYPE_LABELS[claim.sourceType]}
              </span>
              {claim.voteRecord && (
                <span className="pill status-aligned" style={{ fontSize: "0.7rem" }}>
                  {CHAMBER_LABELS[claim.voteRecord.chamber]} · Scrutin {claim.voteRecord.scrutinRef} ·{" "}
                  {VOTE_VALUE_LABELS[claim.voteRecord.voteValue]} ({VOTE_ATTRIBUTION_LABELS[claim.voteRecord.attribution]})
                </span>
              )}
            </div>

            <p style={{ margin: 0, fontSize: "0.84rem", fontWeight: 600 }}>{claim.summary}</p>
            <blockquote
              className="quote-block"
              style={{ "--quote-accent": `var(${accentVar})` } as CSSProperties}
            >
              {claim.quote}
            </blockquote>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "0.45rem 0.75rem",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
              }}
            >
              <span>
                Source : {claim.sourceTitle} ({claim.sourceDate})
              </span>
              {claim.sourceUrl && (
                <a
                  href={claim.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="app-footer-link"
                >
                  Consulter la source <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
              )}
              {claim.archiveUrl && (
                <a
                  href={claim.archiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="app-footer-link"
                >
                  Archive pérenne <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
