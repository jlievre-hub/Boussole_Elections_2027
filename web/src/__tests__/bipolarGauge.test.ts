import { describe, expect, it } from "vitest";
import { computeDivergingBarGeometry } from "../components/ui/BipolarGaugeList";

describe("computeDivergingBarGeometry", () => {
  it("diverges leftward from center for values strictly below 48", () => {
    expect(computeDivergingBarGeometry(20)).toEqual({
      leftPct: 20,
      widthPct: 30,
      side: "left",
    });
    expect(computeDivergingBarGeometry(47)).toEqual({
      leftPct: 47,
      widthPct: 3,
      side: "left",
    });
  });

  it("renders a subtle centered marker in the 48..52 equilibrium dead-zone", () => {
    expect(computeDivergingBarGeometry(48)).toEqual({
      leftPct: 49,
      widthPct: 2,
      side: "center",
    });
    expect(computeDivergingBarGeometry(50)).toEqual({
      leftPct: 49,
      widthPct: 2,
      side: "center",
    });
    expect(computeDivergingBarGeometry(52)).toEqual({
      leftPct: 49,
      widthPct: 2,
      side: "center",
    });
  });

  it("diverges rightward from center for values strictly above 52", () => {
    expect(computeDivergingBarGeometry(53)).toEqual({
      leftPct: 50,
      widthPct: 3,
      side: "right",
    });
    expect(computeDivergingBarGeometry(84)).toEqual({
      leftPct: 50,
      widthPct: 34,
      side: "right",
    });
  });

  it("clamps out-of-range inputs and falls back cleanly on non-finite values", () => {
    expect(computeDivergingBarGeometry(-25)).toEqual({
      leftPct: 0,
      widthPct: 50,
      side: "left",
    });
    expect(computeDivergingBarGeometry(140)).toEqual({
      leftPct: 50,
      widthPct: 50,
      side: "right",
    });
    expect(computeDivergingBarGeometry(Number.NaN)).toEqual({
      leftPct: 49,
      widthPct: 2,
      side: "center",
    });
  });
});
