/**
 * Unbiased v2 client-side scoring engine tests covering axis isolation,
 * N/C coverage thresholds, ★ ×2 weighting, session-seeded shuffling/tie-breaking,
 * and 10,000-profile Monte Carlo non-bias verification.
 */

import { describe, expect, it } from "vitest";
import { loadCoreDataset, loadScoringMatrix } from "../data/loadDataset";
import {
  AXIS_IDS,
  computeOptionScoresForPosition,
  computeScoringReport,
  computeUserAxes,
  getShuffledOptions,
} from "../engine/scoring";
import type {
  AxisId,
  CandidateIndexEntry,
  CoreDataset,
  Dilemma,
  ScoringMatrix,
} from "../types/election";

/**
 * Deterministic PRNG for reproducible Monte Carlo simulations in unit tests.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Loads validated v2 CoreDataset and ScoringMatrix for test suites.
 */
function getValidatedFixtures(): { core: CoreDataset; matrix: ScoringMatrix } {
  const coreRes = loadCoreDataset();
  expect(coreRes.ok).toBe(true);
  if (!coreRes.ok) throw new Error(coreRes.error);

  const matrixRes = loadScoringMatrix(coreRes.data);
  expect(matrixRes.ok).toBe(true);
  if (!matrixRes.ok) throw new Error(matrixRes.error);

  return { core: coreRes.data, matrix: matrixRes.data };
}

/**
 * Builds a minimal two-candidate CoreDataset + ScoringMatrix for isolated unit tests.
 */
function buildSyntheticFixtures(
  dilemmas: Dilemma[],
  candidateIds: string[],
): { core: CoreDataset; matrix: ScoringMatrix } {
  const base = getValidatedFixtures();
  const candidates: CandidateIndexEntry[] = candidateIds.map((id, idx) => ({
    id,
    slug: id,
    name: `Candidate ${idx + 1}`,
    shortName: `C${idx + 1}`,
    partyId: base.core.parties[0].id,
    candidacyStatus: "pilot_sample",
    statusLabel: "Échantillon pilote",
    tagline: "Test profile",
    axes: {
      services: null,
      ecologie: null,
      fiscalite: null,
      economie: null,
      europe: null,
      institutions: null,
    },
    coverageStats: {
      positionedCount: 0,
      totalDilemmas: dilemmas.length,
      withParliamentaryRecord: 0,
      gapDetectedCount: 0,
    },
    lastVerifiedAt: "2026-12-06",
  }));

  const entries: ScoringMatrix["entries"] = {};
  for (const cid of candidateIds) {
    entries[cid] = {};
    for (const d of dilemmas) {
      entries[cid][d.id] = {
        stanceStatus: "pending_program",
        primaryOptionId: null,
        optionScores: {},
        consistency: "no_parliamentary_record",
        confidence: "low",
      };
    }
  }

  return {
    core: {
      ...base.core,
      dilemmas,
      candidates,
    },
    matrix: {
      schemaVersion: "2",
      version: base.matrix.version,
      entries,
    },
  };
}

describe("computeScoringReport v2 invariants", () => {
  it("returns null matchPct (N/C), insufficientCoverage, and null userAxes when 0 dilemmas are answered", () => {
    const { core, matrix } = getValidatedFixtures();

    const report = computeScoringReport(core, matrix, {});
    expect(report.answeredCount).toBe(0);
    expect(report.weightedAnsweredCount).toBe(0);
    expect(report.totalDilemmas).toBe(30);

    for (const axisId of AXIS_IDS) {
      expect(report.userAxes[axisId]).toBeNull();
    }

    for (const r of report.rankings) {
      expect(r.matchPct).toBeNull();
      expect(r.rawMatchPct).toBeNull();
      expect(r.comparedCount).toBe(0);
      expect(r.insufficientCoverage).toBe(true);
    }
  });

  it("scores 100% when matching a candidate's primary options and excludes unaddressed dilemmas from denominator", () => {
    const { core, matrix } = getValidatedFixtures();
    const targetEntries = matrix.entries["droite-rep"];
    const answers: Record<string, string | null> = {};
    for (const d of core.dilemmas) {
      answers[d.id] = targetEntries[d.id].primaryOptionId ?? d.options[0].id;
    }

    const report = computeScoringReport(core, matrix, answers);
    const droite = report.rankings.find((r) => r.candidate.id === "droite-rep")!;

    expect(report.answeredCount).toBe(30);
    expect(droite.unaddressedCount).toBe(2);
    expect(droite.totalPositioned).toBe(28);
    expect(droite.comparedCount).toBe(28);
    expect(droite.insufficientCoverage).toBe(false);
    expect(droite.matchPct).toBe(100);
    expect(report.rankings[0].candidate.id).toBe("droite-rep");
  });

  it("reports gap_detected, nuanced, aligned, and no_parliamentary_record counts accurately", () => {
    const { core, matrix } = getValidatedFixtures();
    const report = computeScoringReport(core, matrix, { d1: "d1_o2" });
    const central = report.rankings.find((r) => r.candidate.id === "central-ref")!;

    expect(central.gapDetectedCount).toBe(2);
    expect(central.nuancedCount).toBe(4);
    expect(central.alignedCount).toBe(23);
    expect(central.noRecordCount).toBe(1);
    expect(central.unaddressedCount).toBe(1);
  });

  it("scopes scoring and coverage strictly to selected dilemmas", () => {
    const { core, matrix } = getValidatedFixtures();
    const ecoOnly = core.dilemmas.filter((d) => d.axisId === "ecologie");
    expect(ecoOnly).toHaveLength(5);

    const gaucheEntries = matrix.entries["gauche-rupture"];
    const answers: Record<string, string | null> = {
      d1: "d1_o3", // Services dilemma outside ecoOnly scope
    };
    for (const d of ecoOnly) {
      answers[d.id] = gaucheEntries[d.id].primaryOptionId;
    }

    const report = computeScoringReport(core, matrix, answers, {
      scopedDilemmas: ecoOnly,
    });
    const gaucheRes = report.rankings.find((r) => r.candidate.id === "gauche-rupture")!;

    expect(report.totalDilemmas).toBe(5);
    expect(report.answeredCount).toBe(5);
    expect(gaucheRes.totalPositioned).toBe(5);
    expect(gaucheRes.comparedCount).toBe(5);
    expect(gaucheRes.matchPct).toBe(100);
    expect(report.userAxes.services).toBeNull();
    expect(report.userAxes.ecologie).toBe(
      core.candidates.find((c) => c.id === "gauche-rupture")!.axes.ecologie,
    );
  });
});

describe("axis isolation invariant", () => {
  it("computes userAxes[axisId] strictly from answered dilemmas of axisId and yields null when 0 answered", () => {
    const { core } = getValidatedFixtures();

    const ecoDilemmas = core.dilemmas.filter((d) => d.axisId === "ecologie");
    const ecoOnlyAnswers: Record<string, string | null> = {};
    for (const d of ecoDilemmas) {
      ecoOnlyAnswers[d.id] = d.options[0].id;
    }

    const axesOnlyEco = computeUserAxes(core.dilemmas, ecoOnlyAnswers);
    expect(axesOnlyEco.ecologie).not.toBeNull();
    for (const other of AXIS_IDS.filter((a) => a !== "ecologie")) {
      expect(axesOnlyEco[other]).toBeNull();
    }

    // Adding extreme answers on all other 5 axes must NOT alter ecologie coordinate.
    const mixedAnswers: Record<string, string | null> = { ...ecoOnlyAnswers };
    for (const d of core.dilemmas) {
      if (d.axisId !== "ecologie") {
        mixedAnswers[d.id] = d.options[d.options.length - 1].id;
      }
    }
    const axesMixed = computeUserAxes(core.dilemmas, mixedAnswers);
    expect(axesMixed.ecologie).toBe(axesOnlyEco.ecologie);
  });

  it("yields exact 0-pt axis gap (userAxes[axisId] === candidate.axes[axisId]) when matching a candidate 100%", () => {
    const { core, matrix } = getValidatedFixtures();

    for (const candidate of core.candidates) {
      const candMatrix = matrix.entries[candidate.id];
      const answers: Record<string, string | null> = {};
      for (const d of core.dilemmas) {
        const entry = candMatrix[d.id];
        if (
          (entry.stanceStatus === "positioned" || entry.stanceStatus === "compromise") &&
          entry.primaryOptionId
        ) {
          answers[d.id] = entry.primaryOptionId;
        }
      }

      const report = computeScoringReport(core, matrix, answers);
      for (const axisId of AXIS_IDS) {
        expect(report.userAxes[axisId]).toBe(candidate.axes[axisId]);
      }
    }
  });
});

describe("N/C and < 50% coverage rule", () => {
  it("flags N/C when comparedCount === 0 and ranks eligible candidates before insufficient-coverage ones", () => {
    const { core: baseCore } = getValidatedFixtures();
    const fourDilemmas = baseCore.dilemmas.slice(0, 4);
    const { core, matrix } = buildSyntheticFixtures(fourDilemmas, [
      "cand-zero",
      "cand-low-cov-100",
      "cand-eligible-20",
    ]);

    // cand-zero: positioned on 0 dilemmas -> comparedCount === 0 -> matchPct === null (N/C)
    // cand-low-cov-100: positioned on only 1 of 4 answered dilemmas (25% < 50%) with 100% score
    matrix.entries["cand-low-cov-100"][fourDilemmas[0].id] = {
      stanceStatus: "positioned",
      primaryOptionId: fourDilemmas[0].options[0].id,
      optionScores: computeOptionScoresForPosition(
        fourDilemmas[0],
        fourDilemmas[0].options[0].id,
      ),
      consistency: "aligned",
      confidence: "high",
    };

    // cand-eligible-20: positioned on 2 of 4 answered dilemmas (50% >= 50%) with low proximity
    for (const idx of [0, 1]) {
      const d = fourDilemmas[idx];
      const furthestOpt = d.options[d.options.length - 1].id;
      matrix.entries["cand-eligible-20"][d.id] = {
        stanceStatus: "positioned",
        primaryOptionId: furthestOpt,
        optionScores: computeOptionScoresForPosition(d, furthestOpt),
        consistency: "aligned",
        confidence: "high",
      };
    }

    const answers: Record<string, string | null> = {};
    for (const d of fourDilemmas) {
      answers[d.id] = d.options[0].id;
    }

    const report = computeScoringReport(core, matrix, answers);
    const zeroRes = report.rankings.find((r) => r.candidate.id === "cand-zero")!;
    const lowCovRes = report.rankings.find((r) => r.candidate.id === "cand-low-cov-100")!;
    const eligibleRes = report.rankings.find((r) => r.candidate.id === "cand-eligible-20")!;

    expect(zeroRes.comparedCount).toBe(0);
    expect(zeroRes.matchPct).toBeNull();
    expect(zeroRes.rawMatchPct).toBeNull();
    expect(zeroRes.insufficientCoverage).toBe(true);

    expect(lowCovRes.comparedCount).toBe(1);
    expect(lowCovRes.matchPct).toBe(100);
    expect(lowCovRes.insufficientCoverage).toBe(true);

    expect(eligibleRes.comparedCount).toBe(2);
    expect(eligibleRes.insufficientCoverage).toBe(false);
    expect(eligibleRes.matchPct!).toBeLessThan(lowCovRes.matchPct!);

    // Eligible candidate MUST rank #1 ahead of 100%-scoring insufficient-coverage candidate.
    expect(report.rankings[0].candidate.id).toBe("cand-eligible-20");
    expect(report.rankings[1].candidate.id).toBe("cand-low-cov-100");
    expect(report.rankings[2].candidate.id).toBe("cand-zero");
  });
});

describe("★ ×2 weighting", () => {
  it("applies double weight to both numerator and denominator", () => {
    const { core: baseCore } = getValidatedFixtures();
    const twoDilemmas = baseCore.dilemmas.slice(0, 2);
    const { core, matrix } = buildSyntheticFixtures(twoDilemmas, ["cand-a"]);

    const d0 = twoDilemmas[0];
    const d1 = twoDilemmas[1];
    const opt0First = d0.options[0].id;
    const opt1Last = d1.options[d1.options.length - 1].id;
    const opt1First = d1.options[0].id;

    // Candidate aligns with user on d0 (score=100) and opposes user on d1 (score=0)
    matrix.entries["cand-a"][d0.id] = {
      stanceStatus: "positioned",
      primaryOptionId: opt0First,
      optionScores: {
        ...computeOptionScoresForPosition(d0, opt0First),
        [opt0First]: 100,
      },
      consistency: "aligned",
      confidence: "high",
    };
    const scoresD1 = computeOptionScoresForPosition(d1, opt1Last);
    matrix.entries["cand-a"][d1.id] = {
      stanceStatus: "positioned",
      primaryOptionId: opt1Last,
      optionScores: {
        ...scoresD1,
        [opt1First]: 0,
        [opt1Last]: 100,
      },
      consistency: "aligned",
      confidence: "high",
    };

    const answers = { [d0.id]: opt0First, [d1.id]: opt1First };

    const equalReport = computeScoringReport(core, matrix, answers);
    expect(equalReport.weightedAnsweredCount).toBe(2);
    expect(equalReport.rankings[0].weightedComparedCount).toBe(2);
    expect(equalReport.rankings[0].matchPct).toBe(50);

    // Weight d0 ×2 -> (100*2 + 0*1) / 3 = 66.67 -> 67
    const boostMatch = computeScoringReport(core, matrix, answers, {
      weights: { [d0.id]: 2 },
    });
    expect(boostMatch.weightedAnsweredCount).toBe(3);
    expect(boostMatch.rankings[0].weightedComparedCount).toBe(3);
    expect(boostMatch.rankings[0].matchPct).toBe(67);

    // Weight d1 ×2 -> (100*1 + 0*2) / 3 = 33.33 -> 33
    const boostOpposite = computeScoringReport(core, matrix, answers, {
      weights: { [d1.id]: 2 },
    });
    expect(boostOpposite.weightedAnsweredCount).toBe(3);
    expect(boostOpposite.rankings[0].weightedComparedCount).toBe(3);
    expect(boostOpposite.rankings[0].matchPct).toBe(33);
  });
});

describe("session-seeded shuffle & deterministic tie-breaking", () => {
  it("shuffles dilemma options deterministically per (dilemma.id, sessionSeed) and varies across seeds", () => {
    const { core } = getValidatedFixtures();
    const d1 = core.dilemmas[0];

    const run1 = getShuffledOptions(d1, 1001).map((o) => o.id);
    const run2 = getShuffledOptions(d1, 1001).map((o) => o.id);
    expect(run1).toEqual(run2);
    expect(new Set(run1)).toEqual(new Set(d1.options.map((o) => o.id)));

    const seenOrders = new Set<string>();
    for (let seed = 1; seed <= 25; seed += 1) {
      seenOrders.add(getShuffledOptions(d1, seed).map((o) => o.id).join(","));
    }
    expect(seenOrders.size).toBeGreaterThan(1);
  });

  it("sets isTied=true on equal scores and breaks ties via sessionSeed rather than alphabetical IDs", () => {
    const { core: baseCore } = getValidatedFixtures();
    const oneDilemma = baseCore.dilemmas.slice(0, 1);
    const d0 = oneDilemma[0];
    const { core, matrix } = buildSyntheticFixtures(oneDilemma, [
      "alpha-cand",
      "zeta-cand",
    ]);

    for (const cid of ["alpha-cand", "zeta-cand"]) {
      matrix.entries[cid][d0.id] = {
        stanceStatus: "positioned",
        primaryOptionId: d0.options[0].id,
        optionScores: computeOptionScoresForPosition(d0, d0.options[0].id),
        consistency: "aligned",
        confidence: "high",
      };
    }

    const answers = { [d0.id]: d0.options[0].id };
    const firstWinners = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const report = computeScoringReport(core, matrix, answers, { sessionSeed: seed });
      expect(report.rankings[0].rank).toBe(1);
      expect(report.rankings[1].rank).toBe(1);
      expect(report.rankings[0].isTied).toBe(true);
      expect(report.rankings[1].isTied).toBe(true);
      firstWinners.add(report.rankings[0].candidate.id);
    }

    // Both alpha-cand and zeta-cand must appear first across seeds (proving non-alphabetical ordering).
    expect(firstWinners.has("alpha-cand")).toBe(true);
    expect(firstWinners.has("zeta-cand")).toBe(true);
  });
});

describe("Monte Carlo non-bias verification (10,000 uniform random user profiles)", () => {
  it("produces balanced mean scores (~50 ± 5) and win rates without central/polar dominance", () => {
    const { core, matrix } = getValidatedFixtures();
    const trials = 10000;
    const rand = createSeededRandom(2027);

    const scoreSums: Record<string, number> = {};
    const winCounts: Record<string, number> = {};
    for (const c of core.candidates) {
      scoreSums[c.id] = 0;
      winCounts[c.id] = 0;
    }

    for (let t = 0; t < trials; t += 1) {
      const answers: Record<AxisId | string, string> = {};
      for (const d of core.dilemmas) {
        const idx = Math.floor(rand() * d.options.length);
        answers[d.id] = d.options[idx].id;
      }

      const report = computeScoringReport(core, matrix, answers, {
        sessionSeed: 1000 + t,
      });

      for (const r of report.rankings) {
        scoreSums[r.candidate.id] += r.rawMatchPct ?? 0;
      }
      winCounts[report.rankings[0].candidate.id] += 1;
    }

    const uniformWinRate = 1 / core.candidates.length; // ~16.7%
    for (const c of core.candidates) {
      const meanScore = scoreSums[c.id] / trials;
      const winRate = winCounts[c.id] / trials;

      // Mean score must stay balanced around 50 (± 5 pts)
      expect(meanScore).toBeGreaterThanOrEqual(45);
      expect(meanScore).toBeLessThanOrEqual(55);

      // No candidate may win > 2x uniform share (~33.3%) or collapse below 5%
      expect(winRate).toBeLessThanOrEqual(uniformWinRate * 2);
      expect(winRate).toBeGreaterThanOrEqual(0.05);
    }
  });
});
