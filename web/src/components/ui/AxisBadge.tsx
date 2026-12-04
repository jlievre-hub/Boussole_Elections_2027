import type { CSSProperties } from "react";
import type { Axis } from "../../types/election";

interface AxisBadgeProps {
  axis: Axis;
  label?: string;
}

/**
 * Displays a thematic pill colored by its axis token.
 */
export function AxisBadge({ axis, label }: AxisBadgeProps) {
  const style = {
    "--badge-color": `var(${axis.colorVar})`,
  } as CSSProperties;

  return (
    <span className="pill axis-badge" style={style}>
      <span aria-hidden="true">{axis.emoji}</span>
      <span>{label ?? axis.label}</span>
    </span>
  );
}
