/**
 * Shared v2 domain contracts for Boussole Présidentielle 2027.
 *
 * Kept strictly independent from React and CSS layers so scoring, validation,
 * and the 3-tier static split dataset remain reusable across UI iterations
 * and stay 100% aligned with the Python editorial pipeline.
 */

export type AxisId =
  | "services"
  | "ecologie"
  | "fiscalite"
  | "economie"
  | "europe"
  | "institutions";

export type StanceStatus =
  | "positioned"
  | "compromise"
  | "silent"
  | "pending_program"
  | "divided";

export type ConsistencyStatus =
  | "aligned"
  | "nuanced"
  | "gap_detected"
  | "no_parliamentary_record";

export type SourceType =
  | "program"
  | "vote"
  | "interview"
  | "bill"
  | "official_response";

export type CandidacyStatus =
  | "pilot_sample"
  | "potential"
  | "declared"
  | "primary"
  | "sponsored_500"
  | "official"
  | "withdrawn";

export type Chamber =
  | "assemblee_nationale"
  | "senat"
  | "parlement_europeen";

export type VoteValue =
  | "for"
  | "against"
  | "abstain"
  | "non_voting"
  | "absent";

export type VoteAttribution =
  | "personal"
  | "group_majority"
  | "government_sponsored";

export type FramingAngle =
  | "budget"
  | "territoire"
  | "quotidien"
  | "fiscal"
  | "reglementation"
  | "long-terme";

export type ConfidenceLevel = "high" | "medium" | "low";

export type PositionShiftType =
  | "initial"
  | "clarification"
  | "nuance"
  | "reversal";

export type DilemmaWeight = 1 | 2;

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

export interface PoliticalParty {
  id: string;
  name: string;
  acronym: string;
  colorHex: string;
  officialUrl?: string;
  parliamentaryGroups?: {
    an?: string;
    senat?: string;
    ep?: string;
  };
  coalitionIds?: string[];
}

export interface VoteRecord {
  chamber: Chamber;
  scrutinRef: string;
  voteValue: VoteValue;
  attribution: VoteAttribution;
}

export interface SourcedClaim {
  summary: string;
  quote: string;
  sourceTitle: string;
  sourceType: SourceType;
  sourceDate: string;
  sourceUrl?: string;
  archiveUrl?: string;
  voteRecord?: VoteRecord;
}

export interface PositionRevision {
  date: string;
  optionId: string | null;
  summary: string;
  sourceTitle: string;
  sourceUrl?: string;
  shiftType: PositionShiftType;
}

export interface CandidatePosition {
  dilemmaId: string;
  stanceStatus: StanceStatus;
  primaryOptionId: string | null;
  optionScores: Record<string, number>;
  promises: SourcedClaim[];
  practices: SourcedClaim[];
  absenceNote?: string;
  consistency: ConsistencyStatus;
  confidence: ConfidenceLevel;
  lastVerifiedAt: string;
  timeline?: PositionRevision[];
}

export interface ProgramMeasure {
  id: string;
  candidateId: string;
  partyId?: string;
  axisId: AxisId;
  subTheme: string;
  title: string;
  summary: string;
  costEstimate?: string;
  costSource?: string;
  linkedDilemmaIds: string[];
  sourceTitle: string;
  sourceUrl?: string;
  archiveUrl?: string;
  status: "active" | "updated" | "dropped";
}

export interface RightOfReply {
  date: string;
  author: string;
  dilemmaId?: string;
  text: string;
  sourceUrl?: string;
}

export interface CandidateCoverageStats {
  positionedCount: number;
  totalDilemmas: number;
  withParliamentaryRecord: number;
  gapDetectedCount: number;
}

export interface CandidateIndexEntry {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  partyId: string;
  supportingPartyIds?: string[];
  candidacyStatus: CandidacyStatus;
  statusLabel: string;
  endorsementsCount?: number;
  endorsementsUpdatedAt?: string;
  tagline: string;
  externalIds?: {
    assembleeId?: string;
    senatId?: string;
    europarlId?: string;
    hatvpId?: string;
  };
  officialProgramUrl?: string;
  axes: Record<AxisId, number | null>;
  coverageStats: CandidateCoverageStats;
  lastVerifiedAt: string;
  rightOfReply?: RightOfReply[];
}

export interface SplitManifest {
  schemaVersion: "2";
  datasetVersion: string;
  generatedAt: string;
  periodAnalyzed: string;
  candidateIds: string[];
}

export interface CoreDataset {
  schemaVersion: "2";
  version: string;
  generatedAt: string;
  periodAnalyzed: string;
  disclaimer: string;
  axes: Axis[];
  dilemmas: Dilemma[];
  parties: PoliticalParty[];
  candidates: CandidateIndexEntry[];
}

export interface ScoringMatrixEntry {
  stanceStatus: StanceStatus;
  primaryOptionId: string | null;
  optionScores: Record<string, number>;
  consistency: ConsistencyStatus;
  confidence: ConfidenceLevel;
}

export interface ScoringMatrix {
  schemaVersion: "2";
  version: string;
  entries: Record<string, Record<string, ScoringMatrixEntry>>;
}

export interface CandidatePositionsFile {
  schemaVersion: "2";
  candidateId: string;
  positions: Record<string, CandidatePosition>;
}

export interface CandidateProgramFile {
  schemaVersion: "2";
  candidateId: string;
  measures: ProgramMeasure[];
}

export interface DilemmaBreakdown {
  dilemmaId: string;
  axisId: AxisId;
  weight: DilemmaWeight;
  userOptionId: string | null;
  candidateOptionId: string | null;
  stanceStatus: StanceStatus;
  score: number | null;
  consistency: ConsistencyStatus;
  confidence: ConfidenceLevel;
}

export interface CandidateMatchResult {
  candidate: CandidateIndexEntry;
  rank: number;
  isTied: boolean;
  matchPct: number | null;
  rawMatchPct: number | null;
  insufficientCoverage: boolean;
  comparedCount: number;
  weightedComparedCount: number;
  totalPositioned: number;
  unaddressedCount: number;
  gapDetectedCount: number;
  noRecordCount: number;
  nuancedCount: number;
  alignedCount: number;
  dilemmaBreakdown: DilemmaBreakdown[];
}

export interface ScoringReport {
  answeredCount: number;
  totalDilemmas: number;
  weightedAnsweredCount: number;
  sessionSeed: number;
  userAxes: Record<AxisId, number | null>;
  rankings: CandidateMatchResult[];
}
