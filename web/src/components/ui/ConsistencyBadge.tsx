import type { ConsistencyStatus } from "../../types/election";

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
  contradiction: {
    symbol: "!",
    label: "Contradiction",
    className: "pill status-contradiction",
  },
  unaddressed: {
    symbol: "—",
    label: "Non positionné",
    className: "pill status-unaddressed",
  },
};

/**
 * Status pill pairing an explicit text label and symbol with semantic colors so
 * status never relies on color alone.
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
