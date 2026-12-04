import type {
  AxisId,
  CandidateMatchResult,
  Dilemma,
  DilemmaBreakdown,
  ElectionDataset,
  ScoringReport,
} from "../types/election";

const AXIS_IDS: readonly AxisId[] = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

/**
 * Computes transparent dilemma-by-dilemma candidate proximity and 6-axis user
 * coordinates entirely client-side.
 *
 * Why unaddressed candidate positions are excluded from the denominator:
 * penalizing or awarding arbitrary default points for an unanswered topic would
 * distort scores; instead we compute the average over shared positioned dilemmas
 * and report the coverage ratio explicitly.
 */
export function computeScoringReport(
  dataset: ElectionDataset,
  answers: Record<string, string | null>,
  scopedDilemmas: Dilemma[] = dataset.dilemmas,
): ScoringReport {
  const answeredDilemmas = scopedDilemmas.filter((d) => {
    const selectedId = answers[d.id];
    return typeof selectedId === "string" && d.options.some((o) => o.id === selectedId);
  });

  const answeredCount = answeredDilemmas.length;

  const userAxes = {} as Record<AxisId, number>;
  for (const axisId of AXIS_IDS) {
    if (answeredCount === 0) {
      userAxes[axisId] = 50;
      continue;
    }

    let sum = 0;
    for (const dilemma of answeredDilemmas) {
      const selectedOptionId = answers[dilemma.id];
      const option = dilemma.options.find((o) => o.id === selectedOptionId);
      sum += option ? option.axisWeights[axisId] : 50;
    }
    userAxes[axisId] = Math.round(sum / answeredCount);
  }

  const rankings: CandidateMatchResult[] = dataset.candidates.map((candidate) => {
    let scoreSum = 0;
    let comparedCount = 0;
    let unaddressedCount = 0;
    let contradictionCount = 0;
    let nuancedCount = 0;
    let alignedCount = 0;
    const dilemmaBreakdown: DilemmaBreakdown[] = [];

    for (const dilemma of scopedDilemmas) {
      const position = candidate.positions[dilemma.id];
      const userOptionId = answers[dilemma.id] ?? null;

      if (!position || position.consistency === "unaddressed" || !position.primaryOptionId) {
        unaddressedCount += 1;
        dilemmaBreakdown.push({
          dilemmaId: dilemma.id,
          axisId: dilemma.axisId,
          userOptionId,
          candidateOptionId: null,
          score: null,
          consistency: "unaddressed",
        });
        continue;
      }

      if (position.consistency === "contradiction") contradictionCount += 1;
      else if (position.consistency === "nuanced") nuancedCount += 1;
      else alignedCount += 1;

      const validUserOption =
        userOptionId && dilemma.options.some((o) => o.id === userOptionId)
          ? userOptionId
          : null;

      let itemScore: number | null = null;
      if (validUserOption) {
        const raw = position.optionScores[validUserOption];
        itemScore = typeof raw === "number" ? raw : 0;
        scoreSum += itemScore;
        comparedCount += 1;
      }

      dilemmaBreakdown.push({
        dilemmaId: dilemma.id,
        axisId: dilemma.axisId,
        userOptionId: validUserOption,
        candidateOptionId: position.primaryOptionId,
        score: itemScore,
        consistency: position.consistency,
      });
    }

    const totalPositioned = scopedDilemmas.length - unaddressedCount;
    const matchPct = comparedCount > 0 ? Math.round(scoreSum / comparedCount) : 0;

    return {
      candidate,
      matchPct,
      comparedCount,
      totalPositioned,
      unaddressedCount,
      contradictionCount,
      nuancedCount,
      alignedCount,
      dilemmaBreakdown,
    };
  });

  rankings.sort((a, b) => {
    if (b.matchPct !== a.matchPct) return b.matchPct - a.matchPct;
    if (b.comparedCount !== a.comparedCount) return b.comparedCount - a.comparedCount;
    return a.candidate.name.localeCompare(b.candidate.name, "fr");
  });

  return {
    answeredCount,
    totalDilemmas: scopedDilemmas.length,
    userAxes,
    rankings,
  };
}
