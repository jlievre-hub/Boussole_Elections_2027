/**
 * Core domain contracts for the Boussole 2027 application.
 * Kept strictly independent from React or styling layers so scoring and
 * datasets remain reusable across UI iterations.
 */

export type AxisId =
  | "services"
  | "ecologie"
  | "fiscalite"
  | "economie"
  | "europe"
  | "institutions";

export type ConsistencyStatus =
  | "aligned"
  | "nuanced"
  | "contradiction"
  | "unaddressed";

export type SourceType = "program" | "vote" | "interview" | "bill";

export type FramingAngle =
  | "budget"
  | "territoire"
  | "quotidien"
  | "fiscal"
  | "reglementation"
  | "long-terme";

export interface Axis {
  id: AxisId;
  label: string;
  shortLabel: string;
  emoji: string;
  colorVar: string;
  description: string;
  leftPole: string;
  rightPole: string;
}

export interface DilemmaOption {
  id: string;
  label: string;
  axisWeights: Record<AxisId, number>;
}

export interface Dilemma {
  id: string;
  axisId: AxisId;
  secondaryAxisId?: AxisId;
  themeLabel: string;
  title: string;
  context: string;
  framingAngle: FramingAngle;
  options: DilemmaOption[];
}

export interface SourcedClaim {
  summary: string;
  quote: string;
  sourceTitle: string;
  sourceType: SourceType;
  sourceDate: string;
  sourceUrl?: string;
}

export interface CandidatePosition {
  dilemmaId: string;
  primaryOptionId: string | null;
  optionScores: Record<string, number>;
  promise: SourcedClaim;
  practice: SourcedClaim;
  consistency: ConsistencyStatus;
}

export interface Candidate {
  id: string;
  name: string;
  shortName: string;
  status: "pre-campaign-sample" | "official";
  statusLabel: string;
  tagline: string;
  axes: Record<AxisId, number>;
  positions: Record<string, CandidatePosition>;
}

export interface ElectionDataset {
  version: string;
  generatedAt: string;
  disclaimer: string;
  axes: Axis[];
  dilemmas: Dilemma[];
  candidates: Candidate[];
}

export interface DilemmaBreakdown {
  dilemmaId: string;
  axisId: AxisId;
  userOptionId: string | null;
  candidateOptionId: string | null;
  score: number | null;
  consistency: ConsistencyStatus;
}

export interface CandidateMatchResult {
  candidate: Candidate;
  matchPct: number;
  comparedCount: number;
  totalPositioned: number;
  unaddressedCount: number;
  contradictionCount: number;
  nuancedCount: number;
  alignedCount: number;
  dilemmaBreakdown: DilemmaBreakdown[];
}

export interface ScoringReport {
  answeredCount: number;
  totalDilemmas: number;
  userAxes: Record<AxisId, number>;
  rankings: CandidateMatchResult[];
}
