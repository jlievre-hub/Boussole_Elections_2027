import type { Axis } from "../../types/election";

interface AxisRibbonProps {
  axes: Axis[];
}

/**
 * Renders a 6-segment flat-color ribbon representing all thematic axes without gradients.
 */
export function AxisRibbon({ axes }: AxisRibbonProps) {
  return (
    <div className="axis-ribbon" aria-hidden="true">
      {axes.map((axis) => (
        <div key={axis.id} style={{ backgroundColor: `var(${axis.colorVar})` }} />
      ))}
    </div>
  );
}
