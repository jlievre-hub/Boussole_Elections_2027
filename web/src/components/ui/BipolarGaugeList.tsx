/**
 * Diverging bipolar theme gauges comparing qualitative stances on each active
 * thematic axis without misleading numerical grades.
 *
 * Uses `var(--brand)` for the user bar and `var(--brand-2)` for the compared
 * candidate bar so the legend dots always match the rendered bars across all
 * five visual and accessibility themes. Handles `null` axis coordinates cleanly.
 */

import type { Axis, AxisId } from "../../types/election";

export interface DivergingBarGeometry {
  leftPct: number;
  widthPct: number;
  side: "left" | "center" | "right";
}

interface BipolarGaugeListProps {
  axes: Axis[];
  userAxes?: Record<AxisId, number | null>;
  candidateAxes: Record<AxisId, number | null>;
  candidateName: string;
  primaryLabel?: string;
  secondaryLabel?: string;
}

/**
 * Computes CSS positioning for a bar diverging horizontally from the 50% center tick.
 *
 * Why a dead-zone around 48..52 instead of a 0px sliver:
 * exact equilibrium values would otherwise disappear completely on screen, so we
 * render a subtle 2% centered marker to make balanced positions readable without
 * implying a preference toward either pole.
 *
 * Args:
 *   value: Axis coordinate in `[0, 100]`.
 *
 * Returns:
 *   CSS `leftPct`, `widthPct`, and qualitative `side`.
 */
export function computeDivergingBarGeometry(value: number): DivergingBarGeometry {
  const safeValue = Number.isFinite(value) ? value : 50;
  const clamped = Math.min(100, Math.max(0, safeValue));

  if (clamped >= 48 && clamped <= 52) {
    return { leftPct: 49, widthPct: 2, side: "center" };
  }
  if (clamped > 52) {
    return { leftPct: 50, widthPct: clamped - 50, side: "right" };
  }
  return { leftPct: clamped, widthPct: 50 - clamped, side: "left" };
}

/**
 * Produces a qualitative accessibility description relative to an axis's two neutral poles.
 */
function describeQualitativePosition(value: number | null, axis: Axis): string {
  if (value === null) {
    return "non évalué sur cet axe";
  }
  const safeValue = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50;
  if (safeValue > 52) {
    return `orienté vers ${axis.rightPole}`;
  }
  if (safeValue < 48) {
    return `orienté vers ${axis.leftPole}`;
  }
  return "en position d'équilibre au centre";
}

/**
 * Renders purely informative, non-clickable diverging bipolar gauges comparing
 * the user's (or first candidate's) qualitative stance against a candidate on each axis.
 */
export function BipolarGaugeList({
  axes,
  userAxes,
  candidateAxes,
  candidateName,
  primaryLabel = "Vous",
  secondaryLabel = "Sélection",
}: BipolarGaugeListProps) {
  const hasPrimary = Boolean(userAxes);

  return (
    <div className="bipolar-gauge-section">
      <div className="bipolar-gauge-header">
        <span className="bipolar-gauge-heading">
          {hasPrimary
            ? `Comparaison par thème : ${primaryLabel} vs ${candidateName}`
            : `Positionnement thématique : ${candidateName}`}
        </span>
        <div className="bipolar-gauge-legend" aria-hidden="true">
          {hasPrimary && (
            <span className="bipolar-legend-item">
              <span
                className="bipolar-legend-dot bipolar-legend-dot--primary"
                style={{ backgroundColor: "var(--brand)" }}
              />
              {primaryLabel}
            </span>
          )}
          <span className="bipolar-legend-item">
            <span
              className="bipolar-legend-dot bipolar-legend-dot--secondary"
              style={{ backgroundColor: "var(--brand-2)" }}
            />
            {secondaryLabel}
          </span>
          <span className="bipolar-legend-item">Centre = équilibre</span>
        </div>
      </div>

      <div className={axes.length === 1 ? "bipolar-gauge-grid is-single" : "bipolar-gauge-grid"}>
        {axes.map((axis) => {
          const userVal = userAxes ? (userAxes[axis.id] ?? null) : null;
          const candVal = candidateAxes[axis.id] ?? null;
          const userGeo = userVal !== null ? computeDivergingBarGeometry(userVal) : null;
          const candGeo = candVal !== null ? computeDivergingBarGeometry(candVal) : null;

          const groupLabel = hasPrimary
            ? `${axis.shortLabel} : ${primaryLabel} ${describeQualitativePosition(userVal, axis)}, ${candidateName} ${describeQualitativePosition(candVal, axis)}.`
            : `${axis.shortLabel} : ${candidateName} ${describeQualitativePosition(candVal, axis)}.`;

          return (
            <div key={axis.id} className="bipolar-gauge-card" role="group" aria-label={groupLabel}>
              <div className="bipolar-gauge-title">
                <span
                  className="bipolar-legend-dot"
                  style={{ backgroundColor: `var(${axis.colorVar})` }}
                  aria-hidden="true"
                />
                <span>
                  {axis.emoji} {axis.shortLabel}
                </span>
              </div>

              {hasPrimary && (
                <div className="bipolar-row">
                  <span className="bipolar-row-label">{primaryLabel}</span>
                  {userGeo ? (
                    <div className="bipolar-track">
                      <div className="bipolar-center-tick" />
                      <div
                        className="bipolar-bar bipolar-bar--primary"
                        style={{
                          left: `${userGeo.leftPct}%`,
                          width: `${userGeo.widthPct}%`,
                          backgroundColor: "var(--brand)",
                        }}
                      />
                    </div>
                  ) : (
                    <span className="bipolar-unassessed">Non évalué</span>
                  )}
                </div>
              )}

              <div className="bipolar-row">
                <span className="bipolar-row-label is-muted">{secondaryLabel}</span>
                {candGeo ? (
                  <div className="bipolar-track">
                    <div className="bipolar-center-tick" />
                    <div
                      className="bipolar-bar bipolar-bar--secondary"
                      style={{
                        left: `${candGeo.leftPct}%`,
                        width: `${candGeo.widthPct}%`,
                        backgroundColor: "var(--brand-2)",
                      }}
                    />
                  </div>
                ) : (
                  <span className="bipolar-unassessed">Non positionné</span>
                )}
              </div>

              <div className="bipolar-poles">
                <span>{axis.leftPole}</span>
                <span className="is-right">{axis.rightPole}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
