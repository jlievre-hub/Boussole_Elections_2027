/**
 * Unbiased client-side scoring engine for Boussole Présidentielle 2027.
 *
 * Mathematical guarantees:
 * 1. Axis isolation: user and candidate axis coordinates on `axisId` average
 *    strictly over dilemmas where `d.axisId === axisId` (returning `null` when
 *    0 dilemmas were answered/positioned on that axis).
 * 2. Max-distance normalization: `optionScores` span `[0, 100]` for every
 *    primary position (exact match = 100, furthest opposite = 0), eliminating
 *    central-candidate expected-score bias.
 * 3. Transparent weighting & coverage: `★ ×2` applies to both numerator and
 *    denominator; candidates with `< 50%` overlap (`comparedCount / answeredCount < 0.5`)
 *    or `comparedCount === 0` are flagged `insufficientCoverage: true`.
 * 4. Zero alphabetical or positional bias: ties are sorted by unrounded
 *    `rawMatchPct`, `comparedCount`, and a deterministic session-seeded FNV-1a
 *    hash; dilemma options are shuffled stably per `(dilemma.id, sessionSeed)`.
 */

import type {
  AxisId,
  CandidateMatchResult,
  CoreDataset,
  Dilemma,
  DilemmaBreakdown,
  DilemmaOption,
  DilemmaWeight,
  ScoringMatrix,
  ScoringReport,
  StanceStatus,
} from "../types/election";

export const AXIS_IDS: readonly AxisId[] = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

export interface ScoringOptions {
  scopedDilemmas?: Dilemma[];
  weights?: Record<string, DilemmaWeight>;
  sessionSeed?: number;
}

/**
 * Computes a deterministic unsigned 32-bit FNV-1a hash of an arbitrary UTF-8 string.
 *
 * Args:
 *   input: Input string to hash.
 *
 * Returns:
 *   Unsigned 32-bit integer hash.
 */
export function hashStringFnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic mulberry32 PRNG seeded with a 32-bit integer.
 * Used exclusively for unbiased option ordering within a session.
 */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns a deterministically shuffled copy of a dilemma's options for a given
 * session seed so monotone left-to-right option ordering never biases choices.
 *
 * Args:
 *   dilemma: Dilemma whose options should be ordered.
 *   sessionSeed: Per-session integer seed.
 *
 * Returns:
 *   New array containing all options in a stable session-specific order.
 */
export function getShuffledOptions(
  dilemma: Dilemma,
  sessionSeed: number,
): DilemmaOption[] {
  const copy = [...dilemma.options];
  const seed = hashStringFnv1a(`${dilemma.id}:${sessionSeed}`);
  const rng = createMulberry32(seed);

  // Standard Fisher-Yates shuffle ensures uniform permutation probability.
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Computes unbiased option proximity scores for a candidate's primary choice
 * on `dilemma.axisId` via exact max-distance normalization.
 *
 * Formula:
 *   `maxDist = max_v |w_v - w_c|`
 *   `score(u) = maxDist === 0 ? 100 : Math.round(100 * (1 - |w_u - w_c| / maxDist))`
 *
 * Args:
 *   dilemma: Dilemma containing `axisId` and candidate options.
 *   primaryOptionId: Candidate's primary chosen option ID.
 *
 * Returns:
 *   Map of `optionId -> integer score in [0, 100]` (empty object if ID unknown).
 */
export function computeOptionScoresForPosition(
  dilemma: Dilemma,
  primaryOptionId: string,
): Record<string, number> {
  const chosen = dilemma.options.find((opt) => opt.id === primaryOptionId);
  if (!chosen) return {};

  const axis = dilemma.axisId;
  const wc = chosen.axisWeights[axis];
  let maxDist = 0;
  for (const opt of dilemma.options) {
    const dist = Math.abs(opt.axisWeights[axis] - wc);
    if (dist > maxDist) maxDist = dist;
  }

  const scores: Record<string, number> = {};
  for (const opt of dilemma.options) {
    if (maxDist === 0) {
      scores[opt.id] = 100;
    } else {
      const dist = Math.abs(opt.axisWeights[axis] - wc);
      scores[opt.id] = Math.round(100 * (1 - dist / maxDist));
    }
  }
  return scores;
}

/**
 * Computes a candidate's 6-axis qualitative coordinates strictly from positioned
 * `primaryOptionId` choices on each axis (`d.axisId === axisId`).
 *
 * Args:
 *   dilemmas: List of dilemmas to aggregate.
 *   candidatePositions: Position entries keyed by dilemma ID.
 *
 * Returns:
 *   Record mapping each `AxisId` to a rounded `[0, 100]` coordinate, or `null`
 *   when the candidate has 0 positioned dilemmas on that axis.
 */
export function computeCandidateAxes(
  dilemmas: Dilemma[],
  candidatePositions: Record<
    string,
    { primaryOptionId: string | null; stanceStatus?: StanceStatus }
  >,
): Record<AxisId, number | null> {
  const result = {} as Record<AxisId, number | null>;
  for (const axisId of AXIS_IDS) {
    let sum = 0;
    let count = 0;
    for (const dilemma of dilemmas) {
      if (dilemma.axisId !== axisId) continue;
      const pos = candidatePositions[dilemma.id];
      if (!pos || !pos.primaryOptionId) continue;
      if (
        pos.stanceStatus &&
        pos.stanceStatus !== "positioned" &&
        pos.stanceStatus !== "compromise"
      ) {
        continue;
      }
      const opt = dilemma.options.find((o) => o.id === pos.primaryOptionId);
      if (!opt) continue;
      sum += opt.axisWeights[axisId];
      count += 1;
    }
    result[axisId] = count > 0 ? Math.round(sum / count) : null;
  }
  return result;
}

/**
 * Computes the user's 6-axis qualitative coordinates strictly over answered
 * dilemmas belonging to each axis (`d.axisId === axisId`).
 *
 * Why strict axis isolation: averaging cross-axis weights across all 30
 * dilemmas pulls every axis toward 50 whenever a user answers unrelated topics.
 *
 * Args:
 *   dilemmas: Scoped list of dilemmas.
 *   answers: User answers keyed by dilemma ID.
 *
 * Returns:
 *   Record mapping each `AxisId` to a rounded `[0, 100]` coordinate, or `null`
 *   when 0 dilemmas were answered on that axis.
 */
export function computeUserAxes(
  dilemmas: Dilemma[],
  answers: Record<string, string | null>,
): Record<AxisId, number | null> {
  const result = {} as Record<AxisId, number | null>;
  for (const axisId of AXIS_IDS) {
    let sum = 0;
    let count = 0;
    for (const dilemma of dilemmas) {
      if (dilemma.axisId !== axisId) continue;
      const selectedId = answers[dilemma.id];
      if (!selectedId) continue;
      const opt = dilemma.options.find((o) => o.id === selectedId);
      if (!opt) continue;
      sum += opt.axisWeights[axisId];
      count += 1;
    }
    result[axisId] = count > 0 ? Math.round(sum / count) : null;
  }
  return result;
}

/**
 * Computes transparent dilemma-by-dilemma candidate proximity rankings and
 * 6-axis user coordinates entirely client-side from `CoreDataset` + `ScoringMatrix`.
 *
 * Args:
 *   core: Validated v2 core dataset (axes, dilemmas, parties, candidate index).
 *   matrix: Validated v2 scoring matrix containing per-candidate option scores.
 *   answers: Map of `dilemmaId -> chosen optionId | null`.
 *   options: Optional scoped dilemmas, `×2` weights, and deterministic `sessionSeed`.
 *
 * Returns:
 *   Complete `ScoringReport` with ranked candidates, tie flags, and coverage indicators.
 */
export function computeScoringReport(
  core: CoreDataset,
  matrix: ScoringMatrix,
  answers: Record<string, string | null>,
  options: ScoringOptions = {},
): ScoringReport {
  const scopedDilemmas = options.scopedDilemmas ?? core.dilemmas;
  const weights = options.weights ?? {};
  const sessionSeed = options.sessionSeed ?? 2027;

  let answeredCount = 0;
  let weightedAnsweredCount = 0;
  for (const d of scopedDilemmas) {
    const selectedId = answers[d.id];
    if (typeof selectedId === "string" && d.options.some((o) => o.id === selectedId)) {
      answeredCount += 1;
      weightedAnsweredCount += weights[d.id] === 2 ? 2 : 1;
    }
  }

  const userAxes = computeUserAxes(scopedDilemmas, answers);

  const rankings: CandidateMatchResult[] = core.candidates.map((candidate) => {
    const candidateMatrix = matrix.entries[candidate.id] ?? {};
    let weightedScoreSum = 0;
    let weightedComparedCount = 0;
    let comparedCount = 0;
    let unaddressedCount = 0;
    let gapDetectedCount = 0;
    let noRecordCount = 0;
    let nuancedCount = 0;
    let alignedCount = 0;
    const dilemmaBreakdown: DilemmaBreakdown[] = [];

    for (const dilemma of scopedDilemmas) {
      const entry = candidateMatrix[dilemma.id];
      const weight: DilemmaWeight = weights[dilemma.id] === 2 ? 2 : 1;
      const rawUserOpt = answers[dilemma.id] ?? null;
      const validUserOption =
        rawUserOpt && dilemma.options.some((o) => o.id === rawUserOpt) ? rawUserOpt : null;

      const isPositioned =
        Boolean(entry) &&
        Boolean(entry.primaryOptionId) &&
        (entry.stanceStatus === "positioned" || entry.stanceStatus === "compromise");

      if (!entry || !isPositioned) {
        unaddressedCount += 1;
        const consistency = entry?.consistency ?? "no_parliamentary_record";
        if (consistency === "no_parliamentary_record") noRecordCount += 1;
        dilemmaBreakdown.push({
          dilemmaId: dilemma.id,
          axisId: dilemma.axisId,
          weight,
          userOptionId: validUserOption,
          candidateOptionId: null,
          stanceStatus: entry?.stanceStatus ?? "pending_program",
          score: null,
          consistency,
          confidence: entry?.confidence ?? "low",
        });
        continue;
      }

      if (entry.consistency === "gap_detected") gapDetectedCount += 1;
      else if (entry.consistency === "no_parliamentary_record") noRecordCount += 1;
      else if (entry.consistency === "nuanced") nuancedCount += 1;
      else alignedCount += 1;

      let itemScore: number | null = null;
      if (validUserOption) {
        const raw = entry.optionScores[validUserOption];
        itemScore = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
        weightedScoreSum += itemScore * weight;
        weightedComparedCount += weight;
        comparedCount += 1;
      }

      dilemmaBreakdown.push({
        dilemmaId: dilemma.id,
        axisId: dilemma.axisId,
        weight,
        userOptionId: validUserOption,
        candidateOptionId: entry.primaryOptionId,
        stanceStatus: entry.stanceStatus,
        score: itemScore,
        consistency: entry.consistency,
        confidence: entry.confidence,
      });
    }

    const totalPositioned = scopedDilemmas.length - unaddressedCount;
    const rawMatchPct =
      weightedComparedCount > 0 ? weightedScoreSum / weightedComparedCount : null;
    const matchPct = rawMatchPct !== null ? Math.round(rawMatchPct) : null;
    const insufficientCoverage =
      comparedCount === 0 || (answeredCount > 0 && comparedCount / answeredCount < 0.5);

    return {
      candidate,
      rank: 0,
      isTied: false,
      matchPct,
      rawMatchPct,
      insufficientCoverage,
      comparedCount,
      weightedComparedCount,
      totalPositioned,
      unaddressedCount,
      gapDetectedCount,
      noRecordCount,
      nuancedCount,
      alignedCount,
      dilemmaBreakdown,
    };
  });

  // Sort strictly without alphabetical bias:
  // 1. Sufficient coverage first
  // 2. Unrounded rawMatchPct descending
  // 3. Compared dilemmas count descending
  // 4. Deterministic session-seeded hash tie-breaker
  rankings.sort((a, b) => {
    if (a.insufficientCoverage !== b.insufficientCoverage) {
      return a.insufficientCoverage ? 1 : -1;
    }
    const rawA = a.rawMatchPct ?? -1;
    const rawB = b.rawMatchPct ?? -1;
    if (rawB !== rawA) return rawB - rawA;
    if (b.comparedCount !== a.comparedCount) return b.comparedCount - a.comparedCount;

    const hashA = hashStringFnv1a(`${a.candidate.id}:${sessionSeed}`);
    const hashB = hashStringFnv1a(`${b.candidate.id}:${sessionSeed}`);
    if (hashA !== hashB) return hashA - hashB;
    return a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0;
  });

  // Assign competition ranks and explicit `isTied` flags for equal displayed percentages.
  for (let i = 0; i < rankings.length; i += 1) {
    const curr = rankings[i];
    const prev = i > 0 ? rankings[i - 1] : null;
    const next = i < rankings.length - 1 ? rankings[i + 1] : null;

    const sameAsPrev =
      prev !== null &&
      prev.insufficientCoverage === curr.insufficientCoverage &&
      curr.matchPct !== null &&
      prev.matchPct === curr.matchPct;

    const sameAsNext =
      next !== null &&
      next.insufficientCoverage === curr.insufficientCoverage &&
      curr.matchPct !== null &&
      next.matchPct === curr.matchPct;

    curr.rank = sameAsPrev ? prev!.rank : i + 1;
    curr.isTied = sameAsPrev || sameAsNext;
  }

  return {
    answeredCount,
    totalDilemmas: scopedDilemmas.length,
    weightedAnsweredCount,
    sessionSeed,
    userAxes,
    rankings,
  };
}
