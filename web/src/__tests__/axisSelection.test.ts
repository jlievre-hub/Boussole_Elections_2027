import { describe, expect, it } from "vitest";
import { computeNextSelectedAxes } from "../hooks/useQuizSession";
import type { AxisId } from "../types/election";

const ALL_AXES: AxisId[] = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

describe("computeNextSelectedAxes", () => {
  it("deselects only the clicked axis when all axes are selected", () => {
    expect(computeNextSelectedAxes(ALL_AXES, "ecologie")).toEqual([
      "services",
      "fiscalite",
      "economie",
      "europe",
      "institutions",
    ]);
  });

  it("accumulates unselected axes during partial selection", () => {
    const step1 = computeNextSelectedAxes(["ecologie"], "fiscalite");
    expect(step1).toEqual(["ecologie", "fiscalite"]);

    const step2 = computeNextSelectedAxes(step1, "europe");
    expect(step2).toEqual(["ecologie", "fiscalite", "europe"]);
  });

  it("deselects an already selected axis on repeat click, down to empty", () => {
    const afterDeselectOne = computeNextSelectedAxes(
      ["ecologie", "fiscalite"],
      "ecologie",
    );
    expect(afterDeselectOne).toEqual(["fiscalite"]);

    const afterDeselectLast = computeNextSelectedAxes(
      afterDeselectOne,
      "fiscalite",
    );
    expect(afterDeselectLast).toEqual([]);
  });

  it("selects the clicked axis when starting from an empty selection", () => {
    expect(computeNextSelectedAxes([], "services")).toEqual(["services"]);
  });
});
