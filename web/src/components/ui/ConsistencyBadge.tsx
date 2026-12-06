/**
 * Factual consistency and stance badges pairing explicit text labels and symbols
 * with semantic colors so status never relies on color alone.
 */

import type { ConsistencyStatus, StanceStatus } from "../../types/election";

interface ConsistencyBadgeProps {
  status: ConsistencyStatus;
}

const CONSISTENCY_META: Record<
  ConsistencyStatus,
  { symbol: string; label: string; className: string }
> = {
  aligned: {
    symbol: "✓",
    label: "Cohérent",
    className: "pill status-aligned",
  },
  nuanced: {
    symbol: "~",
    label: "Nuancé",
    className: "pill status-nuanced",
  },
  gap_detected: {
    symbol: "!",
    label: "Écart relevé",
    className: "pill status-gap",
  },
  no_parliamentary_record: {
    symbol: "—",
    label: "Sans bilan parlementaire",
    className: "pill status-no-record",
  },
};

const STANCE_META: Record<
  StanceStatus,
  { symbol: string; label: string; className: string }
> = {
  positioned: {
    symbol: "●",
    label: "Positionné",
    className: "pill status-aligned",
  },
  compromise: {
    symbol: "◐",
    label: "Position médiane",
    className: "pill status-nuanced",
  },
  silent: {
    symbol: "○",
    label: "Silencieux",
    className: "pill status-no-record",
  },
  pending_program: {
    symbol: "◌",
    label: "Programme en attente",
    className: "pill status-no-record",
  },
  divided: {
    symbol: "⇄",
    label: "Camp partagé",
    className: "pill status-nuanced",
  },
};

/**
 * Renders the factual Promise vs Practice consistency badge.
 */
export function ConsistencyBadge({ status }: ConsistencyBadgeProps) {
  const meta = CONSISTENCY_META[status];
  return (
    <span className={meta.className}>
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}

interface StanceBadgeProps {
  status: StanceStatus;
}

/**
 * Renders the candidate's explicit stance status on a dilemma.
 */
export function StanceBadge({ status }: StanceBadgeProps) {
  const meta = STANCE_META[status];
  return (
    <span className={meta.className}>
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}
