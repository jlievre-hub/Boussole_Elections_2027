import { describe, expect, it } from "vitest";
import { loadBundledDataset, validateDataset } from "../data/loadDataset";
import { buildShareCardSvg, buildSummaryText } from "../engine/exportCard";
import { computeScoringReport } from "../engine/scoring";

describe("loadBundledDataset & validateDataset", () => {
  it("loads and validates the bundled 2027 pilot dataset", () => {
    const result = loadBundledDataset();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.axes).toHaveLength(6);
    expect(result.data.dilemmas).toHaveLength(30);
    expect(result.data.candidates).toHaveLength(6);

    for (const axis of result.data.axes) {
      const count = result.data.dilemmas.filter((d) => d.axisId === axis.id).length;
      expect(count).toBe(5);
      expect(axis.leftPole.trim().length).toBeGreaterThan(0);
      expect(axis.rightPole.trim().length).toBeGreaterThan(0);
    }

    for (const dilemma of result.data.dilemmas) {
      for (const option of dilemma.options) {
        expect(option.label.length).toBeLessThanOrEqual(85);
      }
    }
  });

  it("rejects corrupted datasets cleanly including missing claims and poles", () => {
    const bad = validateDataset({ axes: [], dilemmas: [], candidates: [] });
    expect(bad.ok).toBe(false);

    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const broken = structuredClone(loaded.data) as unknown as Record<string, unknown>;
    const cands = broken.candidates as Array<Record<string, Record<string, Record<string, unknown>>>>;
    cands[0].positions.d1.promise = { summary: "" };
    expect(validateDataset(broken).ok).toBe(false);

    const brokenLeftPole = structuredClone(loaded.data) as unknown as {
      axes: Array<Record<string, unknown>>;
    };
    brokenLeftPole.axes[0].leftPole = "   ";
    expect(validateDataset(brokenLeftPole).ok).toBe(false);

    const brokenRightPole = structuredClone(loaded.data) as unknown as {
      axes: Array<Record<string, unknown>>;
    };
    brokenRightPole.axes[0].rightPole = "";
    expect(validateDataset(brokenRightPole).ok).toBe(false);
  });
});

describe("computeScoringReport", () => {
  it("handles zero answers safely with zero match percentages", () => {
    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const report = computeScoringReport(loaded.data, {});
    expect(report.answeredCount).toBe(0);
    expect(report.totalDilemmas).toBe(30);
    expect(report.rankings.every((r) => r.matchPct === 0 && r.comparedCount === 0)).toBe(true);
  });

  it("scores 100% when user matches a candidate's primary options and excludes unaddressed dilemmas from denominator", () => {
    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const target = loaded.data.candidates.find((c) => c.id === "droite-rep")!;
    const answers: Record<string, string | null> = {};
    for (const d of loaded.data.dilemmas) {
      const pos = target.positions[d.id];
      answers[d.id] = pos.primaryOptionId ?? d.options[0].id;
    }

    const report = computeScoringReport(loaded.data, answers);
    const droiteResult = report.rankings.find((r) => r.candidate.id === "droite-rep")!;

    expect(report.answeredCount).toBe(30);
    expect(droiteResult.unaddressedCount).toBe(2);
    expect(droiteResult.totalPositioned).toBe(28);
    expect(droiteResult.comparedCount).toBe(28);
    expect(droiteResult.matchPct).toBe(100);
    expect(report.rankings[0].candidate.id).toBe("droite-rep");
  });

  it("reports contradiction and nuanced counts accurately", () => {
    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const report = computeScoringReport(loaded.data, { d1: "d1_o2" });
    const central = report.rankings.find((r) => r.candidate.id === "central-ref")!;

    expect(central.contradictionCount).toBe(2);
    expect(central.unaddressedCount).toBe(1);
    expect(central.nuancedCount).toBeGreaterThanOrEqual(1);
  });

  it("scopes scoring and coverage strictly to selected categories", () => {
    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const ecoOnly = loaded.data.dilemmas.filter((d) => d.axisId === "ecologie");
    expect(ecoOnly).toHaveLength(5);

    // Pick gauche-rupture's exact choices on ecologie, but opposite choices on another axis
    const gauche = loaded.data.candidates.find((c) => c.id === "gauche-rupture")!;
    const answers: Record<string, string | null> = {
      d1: "d1_o3", // services (not in ecoOnly)
    };
    for (const d of ecoOnly) {
      answers[d.id] = gauche.positions[d.id].primaryOptionId;
    }

    const report = computeScoringReport(loaded.data, answers, ecoOnly);
    const gaucheRes = report.rankings.find((r) => r.candidate.id === "gauche-rupture")!;

    expect(report.totalDilemmas).toBe(5);
    expect(report.answeredCount).toBe(5);
    expect(gaucheRes.totalPositioned).toBe(5);
    expect(gaucheRes.comparedCount).toBe(5);
    expect(gaucheRes.matchPct).toBe(100);
  });
});

describe("exportCard", () => {
  it("builds plain text summary and gradient-free SVG share card without MBTI codes", () => {
    const loaded = loadBundledDataset();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const report = computeScoringReport(loaded.data, { d1: "d1_o2", d2: "d2_o1" });
    const summary = buildSummaryText(report);
    expect(summary).toContain("Boussole Présidentielle 2027");
    expect(summary).toContain("2/30 situations");
    expect(summary).not.toMatch(/Archétype|EXPL|ASOL|PRGV|BREF|PSOU|TERR|EQCI/);

    const svg = buildShareCardSvg(report, loaded.data.axes, {
      bg: "#f6f7fb",
      surface: "#ffffff",
      border: "#d5d9e5",
      text: "#111827",
      textMuted: "#4b5563",
      textOnSolid: "#ffffff",
      brand: "#4f46e5",
      axisColors: ["#db2777", "#047857", "#b45309", "#4f46e5", "#0e7490", "#c2410c"],
    });
    expect(svg).toContain("<svg");
    expect(svg).toContain("BOUSSOLE 2027");
    expect(svg).not.toContain("linear-gradient");
    expect(svg).not.toMatch(/Archétype|ARCHÉTYPE|EXPL|ASOL|PRGV|BREF|PSOU|TERR|EQCI/);
  });
});
