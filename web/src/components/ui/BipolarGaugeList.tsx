import type { Axis, AxisId } from "../../types/election";

export interface DivergingBarGeometry {
  leftPct: number;
  widthPct: number;
  side: "left" | "center" | "right";
}

interface BipolarGaugeListProps {
  axes: Axis[];
  userAxes: Record<AxisId, number>;
  candidateAxes: Record<AxisId, number>;
  candidateName: string;
}

/**
 * Computes CSS positioning for a bar diverging horizontally from the 50% center tick.
 *
 * Why a dead-zone around 48..52 instead of a 0px sliver:
 * exact equilibrium values would otherwise disappear completely on screen, so we
 * render a subtle 2% centered marker to make balanced positions readable without
 * implying a preference toward either pole.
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
function describeQualitativePosition(value: number, axis: Axis): string {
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
 * the user's qualitative stance against the selected candidate on each active theme.
 *
 * Why no clickable cards or numeric 0–100 grades:
 * avoiding numerical scores prevents reading political positions as a "good" or
 * "bad" grade, while static cards avoid misleading affordances.
 */
export function BipolarGaugeList({
  axes,
  userAxes,
  candidateAxes,
  candidateName,
}: BipolarGaugeListProps) {
  return (
    <div className="bipolar-gauge-section">
      <div className="bipolar-gauge-header">
        <span className="bipolar-gauge-heading">
          Comparaison par thème : Vous vs {candidateName}
        </span>
        <div className="bipolar-gauge-legend" aria-hidden="true">
          <span className="bipolar-legend-item">
            <span
              className="bipolar-legend-dot"
              style={{ backgroundColor: "var(--brand)" }}
            />
            Vous
          </span>
          <span className="bipolar-legend-item">
            <span
              className="bipolar-legend-dot"
              style={{ backgroundColor: "var(--border-strong)" }}
            />
            Sélection
          </span>
          <span className="bipolar-legend-item">Centre = équilibre</span>
        </div>
      </div>

      <div className={axes.length === 1 ? "bipolar-gauge-grid is-single" : "bipolar-gauge-grid"}>
        {axes.map((axis) => {
          const userVal = userAxes[axis.id] ?? 50;
          const candVal = candidateAxes[axis.id] ?? 50;
          const userGeo = computeDivergingBarGeometry(userVal);
          const candGeo = computeDivergingBarGeometry(candVal);

          const groupLabel = `${axis.shortLabel} : Vous ${describeQualitativePosition(userVal, axis)}, ${candidateName} ${describeQualitativePosition(candVal, axis)}.`;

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

              <div className="bipolar-row">
                <span className="bipolar-row-label">Vous</span>
                <div className="bipolar-track">
                  <div className="bipolar-center-tick" />
                  <div
                    className="bipolar-bar"
                    style={{
                      left: `${userGeo.leftPct}%`,
                      width: `${userGeo.widthPct}%`,
                      backgroundColor: "var(--brand)",
                    }}
                  />
                </div>
              </div>

              <div className="bipolar-row">
                <span className="bipolar-row-label is-muted">Sélection</span>
                <div className="bipolar-track">
                  <div className="bipolar-center-tick" />
                  <div
                    className="bipolar-bar"
                    style={{
                      left: `${candGeo.leftPct}%`,
                      width: `${candGeo.widthPct}%`,
                      backgroundColor: `var(${axis.colorVar})`,
                    }}
                  />
                </div>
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
