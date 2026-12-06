/**
 * 3-tier static split dataset loader and strict schema v2 validators.
 *
 * Loads `manifest.json`, `core.json`, and `scoring-matrix.json` statically via
 * Vite JSON imports, and lazily loads per-candidate `positions.json` and
 * `program.json` chunks through `import.meta.glob` so the browser performs zero
 * runtime network API calls (preserving CSP `connect-src 'none'`).
 */

import rawCore from "./split/core.json";
import rawManifest from "./split/manifest.json";
import rawScoringMatrix from "./split/scoring-matrix.json";
import type {
  AxisId,
  CandidacyStatus,
  CandidateIndexEntry,
  CandidatePosition,
  CandidatePositionsFile,
  CandidateProgramFile,
  Chamber,
  ConfidenceLevel,
  ConsistencyStatus,
  CoreDataset,
  PoliticalParty,
  ProgramMeasure,
  ScoringMatrix,
  ScoringMatrixEntry,
  SourceType,
  SplitManifest,
  StanceStatus,
  VoteAttribution,
  VoteValue,
} from "../types/election";

const REQUIRED_AXES: readonly AxisId[] = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

const VALID_STANCE_STATUSES: readonly StanceStatus[] = [
  "positioned",
  "compromise",
  "silent",
  "pending_program",
  "divided",
];

const VALID_CONSISTENCY: readonly ConsistencyStatus[] = [
  "aligned",
  "nuanced",
  "gap_detected",
  "no_parliamentary_record",
];

const VALID_SOURCE_TYPES: readonly SourceType[] = [
  "program",
  "vote",
  "interview",
  "bill",
  "official_response",
];

const VALID_CANDIDACY_STATUSES: readonly CandidacyStatus[] = [
  "pilot_sample",
  "potential",
  "declared",
  "primary",
  "sponsored_500",
  "official",
  "withdrawn",
];

const VALID_CONFIDENCE: readonly ConfidenceLevel[] = ["high", "medium", "low"];

const VALID_CHAMBERS: readonly Chamber[] = [
  "assemblee_nationale",
  "senat",
  "parlement_europeen",
];

const VALID_VOTE_VALUES: readonly VoteValue[] = [
  "for",
  "against",
  "abstain",
  "non_voting",
  "absent",
];

const VALID_VOTE_ATTRIBUTIONS: readonly VoteAttribution[] = [
  "personal",
  "group_majority",
  "government_sponsored",
];

const COLOR_VAR_REGEX = /^--[a-z0-9-]+$/;
// Accept 3-, 6-, and 8-digit hex colors to stay in parity with Python schema.py.
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type DatasetResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

// Vite code-splits each candidate's proofs and program into static ES chunks.
const positionModules = import.meta.glob<{ default: unknown }>(
  "./split/candidates/*/positions.json",
);

const programModules = import.meta.glob<{ default: unknown }>(
  "./split/candidates/*/program.json",
);

const positionsCache = new Map<string, DatasetResult<CandidatePositionsFile>>();
const programCache = new Map<string, DatasetResult<CandidateProgramFile>>();

/**
 * Checks whether a value is a non-empty string after trimming.
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Checks whether a value is a finite number within [0, 100].
 */
function isScoreInRange(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

/**
 * Checks whether a URL string is a well-formed `https://` URL.
 *
 * Why strictly `https://`: prevents `javascript:` or `data:` URI injection and
 * guarantees secure clickable source citations across all user browsers.
 */
export function isValidHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Checks whether an optional value is absent (`undefined`, `null`, or empty string).
 * Matches Python `schema.py` optional field semantics.
 */
function isAbsentOptional(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim().length === 0);
}

/**
 * Validates a single SourcedClaim object, enforcing HTTPS URLs whenever present
 * and mandatory `sourceUrl` for non-pilot real candidates.
 */
function validateSourcedClaim(
  claim: unknown,
  context: string,
  requireSourceUrl: boolean,
): string | null {
  if (!claim || typeof claim !== "object") {
    return `Source manquante ou invalide (${context}).`;
  }
  const c = claim as Record<string, unknown>;
  for (const field of ["summary", "quote", "sourceTitle", "sourceDate"] as const) {
    if (!isNonEmptyString(c[field])) {
      return `Champ '${field}' manquant ou vide (${context}).`;
    }
  }
  if (!VALID_SOURCE_TYPES.includes(c.sourceType as SourceType)) {
    return `Type de source invalide (${context}).`;
  }
  if (!isAbsentOptional(c.sourceUrl) && !isValidHttpsUrl(c.sourceUrl)) {
    return `URL source invalide — https:// requis (${context}).`;
  }
  if (requireSourceUrl && !isValidHttpsUrl(c.sourceUrl)) {
    return `URL source https:// obligatoire pour un candidat réel (${context}).`;
  }
  if (!isAbsentOptional(c.archiveUrl) && !isValidHttpsUrl(c.archiveUrl)) {
    return `URL d'archive invalide — https:// requis (${context}).`;
  }
  if (c.voteRecord !== undefined && c.voteRecord !== null) {
    if (typeof c.voteRecord !== "object") {
      return `voteRecord invalide (${context}).`;
    }
    const vr = c.voteRecord as Record<string, unknown>;
    if (!VALID_CHAMBERS.includes(vr.chamber as Chamber)) {
      return `Chambre parlementaire invalide (${context}).`;
    }
    if (!isNonEmptyString(vr.scrutinRef)) {
      return `Référence de scrutin manquante (${context}).`;
    }
    if (!VALID_VOTE_VALUES.includes(vr.voteValue as VoteValue)) {
      return `Valeur de vote invalide (${context}).`;
    }
    if (!VALID_VOTE_ATTRIBUTIONS.includes(vr.attribution as VoteAttribution)) {
      return `Attribution de vote invalide (${context}).`;
    }
  }
  return null;
}

/**
 * Validates whether a stance status represents an actively positioned choice.
 */
function isPositionedStance(status: StanceStatus): boolean {
  return status === "positioned" || status === "compromise";
}

/**
 * Validates `core.json` against the v2 domain contract.
 *
 * Args:
 *   candidateData: Parsed JSON payload to validate.
 *
 * Returns:
 *   Typed `DatasetResult<CoreDataset>` with a descriptive French error message on failure.
 */
export function validateCoreDataset(candidateData: unknown): DatasetResult<CoreDataset> {
  if (!candidateData || typeof candidateData !== "object") {
    return { ok: false, error: "Le jeu de données core.json est vide ou mal formé." };
  }

  const data = candidateData as Partial<CoreDataset>;
  if (data.schemaVersion !== "2") {
    return { ok: false, error: "Version de schéma core.json attendue : '2'." };
  }
  for (const field of ["version", "generatedAt", "periodAnalyzed", "disclaimer"] as const) {
    if (!isNonEmptyString(data[field])) {
      return { ok: false, error: `Métadonnée '${field}' manquante ou vide dans core.json.` };
    }
  }
  if (!ISO_DATE_REGEX.test(data.generatedAt!)) {
    return { ok: false, error: `Date generatedAt invalide dans core.json : ${data.generatedAt}.` };
  }

  if (!Array.isArray(data.axes) || data.axes.length !== REQUIRED_AXES.length) {
    return { ok: false, error: "Le jeu de données doit contenir exactement 6 axes thématiques." };
  }

  const axisSet = new Set<AxisId>();
  for (const axis of data.axes) {
    if (!axis || typeof axis !== "object") {
      return { ok: false, error: "Définition d'axe invalide." };
    }
    if (axisSet.has(axis.id)) {
      return { ok: false, error: `Identifiant d'axe dupliqué : ${axis.id}.` };
    }
    if (
      !isNonEmptyString(axis.label) ||
      !isNonEmptyString(axis.shortLabel) ||
      !isNonEmptyString(axis.description)
    ) {
      return { ok: false, error: `Libellé ou description manquant pour l'axe : ${axis.id}.` };
    }
    if (!isNonEmptyString(axis.leftPole) || !isNonEmptyString(axis.rightPole)) {
      return {
        ok: false,
        error: `Pôles gauche/droite manquants ou vides pour l'axe : ${axis.id}.`,
      };
    }
    if (typeof axis.colorVar !== "string" || !COLOR_VAR_REGEX.test(axis.colorVar)) {
      return {
        ok: false,
        error: `Variable CSS colorVar invalide pour l'axe ${axis.id} : ${String(axis.colorVar)}.`,
      };
    }
    axisSet.add(axis.id);
  }
  for (const req of REQUIRED_AXES) {
    if (!axisSet.has(req)) {
      return { ok: false, error: `Axe obligatoire manquant dans le dataset : ${req}.` };
    }
  }

  if (!Array.isArray(data.dilemmas) || data.dilemmas.length === 0) {
    return { ok: false, error: "Aucune situation trouvée dans core.json." };
  }

  const dilemmaIds = new Set<string>();
  for (const dilemma of data.dilemmas) {
    if (!isNonEmptyString(dilemma.id)) {
      return { ok: false, error: "Identifiant de situation manquant." };
    }
    if (dilemmaIds.has(dilemma.id)) {
      return { ok: false, error: `Identifiant de situation dupliqué : ${dilemma.id}.` };
    }
    if (!axisSet.has(dilemma.axisId)) {
      return { ok: false, error: `Axe inconnu sur la situation ${dilemma.id}.` };
    }
    if (
      !isNonEmptyString(dilemma.title) ||
      !isNonEmptyString(dilemma.context) ||
      !isNonEmptyString(dilemma.themeLabel)
    ) {
      return { ok: false, error: `Texte manquant sur la situation ${dilemma.id}.` };
    }
    if (!Array.isArray(dilemma.options) || dilemma.options.length < 3) {
      return { ok: false, error: `La situation ${dilemma.id} doit proposer au moins 3 choix.` };
    }
    const optIds = new Set<string>();
    for (const opt of dilemma.options) {
      if (!isNonEmptyString(opt.id) || !isNonEmptyString(opt.label)) {
        return { ok: false, error: `Option invalide sur la situation ${dilemma.id}.` };
      }
      if (optIds.has(opt.id)) {
        return { ok: false, error: `Option dupliquée (${opt.id}) sur ${dilemma.id}.` };
      }
      for (const axisId of REQUIRED_AXES) {
        if (!isScoreInRange(opt.axisWeights?.[axisId])) {
          return {
            ok: false,
            error: `Poids d'axe invalide (${axisId}) sur ${dilemma.id}/${opt.id}.`,
          };
        }
      }
      optIds.add(opt.id);
    }
    dilemmaIds.add(dilemma.id);
  }

  if (!Array.isArray(data.parties) || data.parties.length === 0) {
    return { ok: false, error: "Aucun parti ou bloc politique trouvé dans core.json." };
  }

  const partyIds = new Set<string>();
  for (const party of data.parties as PoliticalParty[]) {
    if (!isNonEmptyString(party.id) || !isNonEmptyString(party.name) || !isNonEmptyString(party.acronym)) {
      return { ok: false, error: "Métadonnée de parti manquante ou vide." };
    }
    if (partyIds.has(party.id)) {
      return { ok: false, error: `Identifiant de parti dupliqué : ${party.id}.` };
    }
    if (typeof party.colorHex !== "string" || !HEX_COLOR_REGEX.test(party.colorHex)) {
      return { ok: false, error: `Couleur hexadécimale invalide pour le parti ${party.id}.` };
    }
    if (!isAbsentOptional(party.officialUrl) && !isValidHttpsUrl(party.officialUrl)) {
      return { ok: false, error: `URL officielle invalide pour le parti ${party.id}.` };
    }
    partyIds.add(party.id);
  }

  if (!Array.isArray(data.candidates) || data.candidates.length === 0) {
    return { ok: false, error: "Aucun candidat trouvé dans core.json." };
  }

  const candidateIds = new Set<string>();
  const candidateSlugs = new Set<string>();
  for (const cand of data.candidates as CandidateIndexEntry[]) {
    if (
      !isNonEmptyString(cand.id) ||
      !isNonEmptyString(cand.slug) ||
      !isNonEmptyString(cand.name) ||
      !isNonEmptyString(cand.shortName) ||
      !isNonEmptyString(cand.statusLabel) ||
      !isNonEmptyString(cand.tagline)
    ) {
      return { ok: false, error: `Métadonnée de candidat manquante pour ${String(cand.id)}.` };
    }
    if (candidateIds.has(cand.id)) {
      return { ok: false, error: `Identifiant de candidat dupliqué : ${cand.id}.` };
    }
    if (candidateSlugs.has(cand.slug)) {
      return { ok: false, error: `Slug de candidat dupliqué : ${cand.slug}.` };
    }
    if (!partyIds.has(cand.partyId)) {
      return { ok: false, error: `Parti inconnu (${cand.partyId}) pour le candidat ${cand.id}.` };
    }
    if (!VALID_CANDIDACY_STATUSES.includes(cand.candidacyStatus)) {
      return { ok: false, error: `Statut de candidature invalide pour ${cand.id}.` };
    }
    if (!isAbsentOptional(cand.officialProgramUrl) && !isValidHttpsUrl(cand.officialProgramUrl)) {
      return { ok: false, error: `URL de programme invalide pour ${cand.id}.` };
    }
    for (const axisId of REQUIRED_AXES) {
      const val = cand.axes?.[axisId];
      if (val !== null && !isScoreInRange(val)) {
        return { ok: false, error: `Score d'axe invalide (${axisId}) pour ${cand.id}.` };
      }
    }
    if (
      !cand.coverageStats ||
      typeof cand.coverageStats.positionedCount !== "number" ||
      typeof cand.coverageStats.totalDilemmas !== "number"
    ) {
      return { ok: false, error: `coverageStats manquant pour ${cand.id}.` };
    }
    candidateIds.add(cand.id);
    candidateSlugs.add(cand.slug);
  }

  return { ok: true, data: data as CoreDataset };
}

/**
 * Validates `scoring-matrix.json` and optionally cross-checks every candidate
 * and dilemma entry against `core`.
 *
 * Args:
 *   raw: Parsed scoring matrix payload.
 *   core: Optional validated CoreDataset for referential integrity checks.
 *
 * Returns:
 *   Typed `DatasetResult<ScoringMatrix>`.
 */
export function validateScoringMatrix(
  raw: unknown,
  core?: CoreDataset,
): DatasetResult<ScoringMatrix> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "La matrice de scoring est vide ou mal formée." };
  }
  const matrix = raw as Partial<ScoringMatrix>;
  if (matrix.schemaVersion !== "2") {
    return { ok: false, error: "Version de schéma scoring-matrix.json attendue : '2'." };
  }
  if (!isNonEmptyString(matrix.version)) {
    return { ok: false, error: "Champ 'version' manquant dans scoring-matrix.json." };
  }
  if (!matrix.entries || typeof matrix.entries !== "object") {
    return { ok: false, error: "Champ 'entries' manquant dans scoring-matrix.json." };
  }

  const dilemmaOptionMap = core
    ? new Map(core.dilemmas.map((d) => [d.id, new Set(d.options.map((o) => o.id))]))
    : null;

  const candidateIdsToCheck = core
    ? core.candidates.map((c) => c.id)
    : Object.keys(matrix.entries);

  for (const candId of candidateIdsToCheck) {
    const candEntries = matrix.entries[candId];
    if (!candEntries || typeof candEntries !== "object") {
      return { ok: false, error: `Entrées de matrice manquantes pour le candidat ${candId}.` };
    }

    const dilemmaIdsToCheck = core
      ? core.dilemmas.map((d) => d.id)
      : Object.keys(candEntries);

    for (const dilemmaId of dilemmaIdsToCheck) {
      const entry = candEntries[dilemmaId] as ScoringMatrixEntry | undefined;
      if (!entry || typeof entry !== "object") {
        return {
          ok: false,
          error: `Entrée de matrice manquante pour ${candId}/${dilemmaId}.`,
        };
      }
      if (!VALID_STANCE_STATUSES.includes(entry.stanceStatus)) {
        return {
          ok: false,
          error: `stanceStatus invalide dans la matrice (${candId}/${dilemmaId}).`,
        };
      }
      if (!VALID_CONSISTENCY.includes(entry.consistency)) {
        return {
          ok: false,
          error: `consistency invalide dans la matrice (${candId}/${dilemmaId}).`,
        };
      }
      if (!VALID_CONFIDENCE.includes(entry.confidence)) {
        return {
          ok: false,
          error: `confidence invalide dans la matrice (${candId}/${dilemmaId}).`,
        };
      }

      const validOpts = dilemmaOptionMap?.get(dilemmaId);
      if (isPositionedStance(entry.stanceStatus)) {
        if (!isNonEmptyString(entry.primaryOptionId)) {
          return {
            ok: false,
            error: `primaryOptionId requis pour une position active (${candId}/${dilemmaId}).`,
          };
        }
        if (validOpts && !validOpts.has(entry.primaryOptionId)) {
          return {
            ok: false,
            error: `primaryOptionId inconnu (${entry.primaryOptionId}) pour ${candId}/${dilemmaId}.`,
          };
        }
        if (!entry.optionScores || typeof entry.optionScores !== "object") {
          return {
            ok: false,
            error: `optionScores manquant pour ${candId}/${dilemmaId}.`,
          };
        }
        const optKeys = validOpts ? Array.from(validOpts) : Object.keys(entry.optionScores);
        for (const optId of optKeys) {
          if (!isScoreInRange(entry.optionScores[optId])) {
            return {
              ok: false,
              error: `Score d'option hors bornes [0,100] (${optId}) pour ${candId}/${dilemmaId}.`,
            };
          }
        }
        if (entry.optionScores[entry.primaryOptionId] !== 100) {
          return {
            ok: false,
            error: `Le score de primaryOptionId doit valoir 100 (${candId}/${dilemmaId}).`,
          };
        }
      } else {
        if (entry.primaryOptionId !== null) {
          return {
            ok: false,
            error: `primaryOptionId doit être null pour un statut non positionné (${candId}/${dilemmaId}).`,
          };
        }
        if (entry.optionScores && Object.keys(entry.optionScores).length > 0) {
          return {
            ok: false,
            error: `optionScores doit être vide pour un statut non positionné (${candId}/${dilemmaId}).`,
          };
        }
      }
    }
  }

  return { ok: true, data: matrix as ScoringMatrix };
}

/**
 * Validates a per-candidate `positions.json` chunk against the v2 schema.
 *
 * Args:
 *   raw: Parsed candidate positions payload.
 *   core: Optional validated CoreDataset used to check candidate status and option IDs.
 *
 * Returns:
 *   Typed `DatasetResult<CandidatePositionsFile>`.
 */
export function validateCandidatePositions(
  raw: unknown,
  core?: CoreDataset,
): DatasetResult<CandidatePositionsFile> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Le fichier positions.json du candidat est invalide." };
  }
  const file = raw as Partial<CandidatePositionsFile>;
  if (file.schemaVersion !== "2") {
    return { ok: false, error: "Version de schéma positions.json attendue : '2'." };
  }
  if (!isNonEmptyString(file.candidateId)) {
    return { ok: false, error: "Champ 'candidateId' manquant dans positions.json." };
  }
  if (!file.positions || typeof file.positions !== "object") {
    return { ok: false, error: `Champ 'positions' manquant pour ${file.candidateId}.` };
  }

  const candidateMeta = core?.candidates.find((c) => c.id === file.candidateId);
  const requireHttpsUrls =
    candidateMeta !== undefined && candidateMeta.candidacyStatus !== "pilot_sample";
  const dilemmaOptionMap = core
    ? new Map(core.dilemmas.map((d) => [d.id, new Set(d.options.map((o) => o.id))]))
    : null;

  for (const [dilemmaId, pos] of Object.entries(file.positions) as Array<
    [string, CandidatePosition]
  >) {
    if (!pos || typeof pos !== "object") {
      return { ok: false, error: `Position invalide (${file.candidateId}/${dilemmaId}).` };
    }
    if (!VALID_STANCE_STATUSES.includes(pos.stanceStatus)) {
      return { ok: false, error: `stanceStatus invalide (${file.candidateId}/${dilemmaId}).` };
    }
    if (!VALID_CONSISTENCY.includes(pos.consistency)) {
      return { ok: false, error: `consistency invalide (${file.candidateId}/${dilemmaId}).` };
    }
    if (!VALID_CONFIDENCE.includes(pos.confidence)) {
      return { ok: false, error: `confidence invalide (${file.candidateId}/${dilemmaId}).` };
    }
    if (!isNonEmptyString(pos.lastVerifiedAt)) {
      return { ok: false, error: `lastVerifiedAt manquant (${file.candidateId}/${dilemmaId}).` };
    }
    if (!Array.isArray(pos.promises) || !Array.isArray(pos.practices)) {
      return {
        ok: false,
        error: `promises/practices doivent être des tableaux (${file.candidateId}/${dilemmaId}).`,
      };
    }

    const validOpts = dilemmaOptionMap?.get(dilemmaId);
    if (isPositionedStance(pos.stanceStatus)) {
      if (!isNonEmptyString(pos.primaryOptionId)) {
        return {
          ok: false,
          error: `primaryOptionId requis (${file.candidateId}/${dilemmaId}).`,
        };
      }
      if (validOpts && !validOpts.has(pos.primaryOptionId)) {
        return {
          ok: false,
          error: `primaryOptionId inconnu (${pos.primaryOptionId}) sur ${file.candidateId}/${dilemmaId}.`,
        };
      }
      for (const [optId, score] of Object.entries(pos.optionScores ?? {})) {
        if (!isScoreInRange(score)) {
          return {
            ok: false,
            error: `optionScores[${optId}] hors bornes (${file.candidateId}/${dilemmaId}).`,
          };
        }
      }
    } else if (pos.primaryOptionId !== null) {
      return {
        ok: false,
        error: `primaryOptionId doit être null hors position active (${file.candidateId}/${dilemmaId}).`,
      };
    }

    for (let i = 0; i < pos.promises.length; i += 1) {
      const err = validateSourcedClaim(
        pos.promises[i],
        `${file.candidateId}/${dilemmaId}.promises[${i}]`,
        requireHttpsUrls,
      );
      if (err) return { ok: false, error: err };
    }
    for (let i = 0; i < pos.practices.length; i += 1) {
      const err = validateSourcedClaim(
        pos.practices[i],
        `${file.candidateId}/${dilemmaId}.practices[${i}]`,
        requireHttpsUrls,
      );
      if (err) return { ok: false, error: err };
    }

    if (pos.timeline !== undefined) {
      if (!Array.isArray(pos.timeline)) {
        return { ok: false, error: `timeline invalide (${file.candidateId}/${dilemmaId}).` };
      }
      for (const rev of pos.timeline) {
        if (!isNonEmptyString(rev.date) || !isNonEmptyString(rev.summary) || !isNonEmptyString(rev.sourceTitle)) {
          return { ok: false, error: `Entrée timeline incomplète (${file.candidateId}/${dilemmaId}).` };
        }
        if (!isAbsentOptional(rev.sourceUrl) && !isValidHttpsUrl(rev.sourceUrl)) {
          return { ok: false, error: `URL timeline invalide (${file.candidateId}/${dilemmaId}).` };
        }
      }
    }
  }

  return { ok: true, data: file as CandidatePositionsFile };
}

/**
 * Validates a per-candidate `program.json` chunk containing structured program measures.
 *
 * Args:
 *   raw: Parsed candidate program payload.
 *   core: Optional validated CoreDataset for candidate status URL enforcement.
 *
 * Returns:
 *   Typed `DatasetResult<CandidateProgramFile>`.
 */
export function validateCandidateProgram(
  raw: unknown,
  core?: CoreDataset,
): DatasetResult<CandidateProgramFile> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Le fichier program.json du candidat est invalide." };
  }
  const file = raw as Partial<CandidateProgramFile>;
  if (file.schemaVersion !== "2") {
    return { ok: false, error: "Version de schéma program.json attendue : '2'." };
  }
  if (!isNonEmptyString(file.candidateId)) {
    return { ok: false, error: "Champ 'candidateId' manquant dans program.json." };
  }
  if (!Array.isArray(file.measures)) {
    return { ok: false, error: `Champ 'measures' manquant pour ${file.candidateId}.` };
  }

  const candidateMeta = core?.candidates.find((c) => c.id === file.candidateId);
  const requireHttpsUrls =
    candidateMeta !== undefined && candidateMeta.candidacyStatus !== "pilot_sample";
  const axisSet = new Set<string>(REQUIRED_AXES);
  const measureIds = new Set<string>();

  for (const measure of file.measures as ProgramMeasure[]) {
    if (
      !isNonEmptyString(measure.id) ||
      !isNonEmptyString(measure.title) ||
      !isNonEmptyString(measure.summary) ||
      !isNonEmptyString(measure.sourceTitle)
    ) {
      return { ok: false, error: `Mesure de programme incomplète pour ${file.candidateId}.` };
    }
    if (measureIds.has(measure.id)) {
      return { ok: false, error: `Identifiant de mesure dupliqué : ${measure.id}.` };
    }
    if (!axisSet.has(measure.axisId)) {
      return { ok: false, error: `Axe inconnu sur la mesure ${measure.id}.` };
    }
    if (!isAbsentOptional(measure.sourceUrl) && !isValidHttpsUrl(measure.sourceUrl)) {
      return { ok: false, error: `URL source invalide sur la mesure ${measure.id}.` };
    }
    if (requireHttpsUrls && !isValidHttpsUrl(measure.sourceUrl)) {
      return { ok: false, error: `URL source https:// requise sur la mesure ${measure.id}.` };
    }
    if (!isAbsentOptional(measure.archiveUrl) && !isValidHttpsUrl(measure.archiveUrl)) {
      return { ok: false, error: `URL archive invalide sur la mesure ${measure.id}.` };
    }
    measureIds.add(measure.id);
  }

  return { ok: true, data: file as CandidateProgramFile };
}

/**
 * Loads and validates the bundled `split/core.json` synchronously.
 *
 * Returns:
 *   Validated `CoreDataset` or an explicit validation error.
 */
export function loadCoreDataset(): DatasetResult<CoreDataset> {
  const manifest = rawManifest as Partial<SplitManifest>;
  if (manifest.schemaVersion !== "2") {
    return { ok: false, error: "Manifest split/manifest.json invalide (schemaVersion '2' requis)." };
  }
  return validateCoreDataset(rawCore);
}

/**
 * Loads and validates the bundled `split/scoring-matrix.json` synchronously.
 *
 * Args:
 *   core: Optional pre-validated CoreDataset for cross-checking IDs and option bounds.
 *
 * Returns:
 *   Validated `ScoringMatrix` or an explicit validation error.
 */
export function loadScoringMatrix(core?: CoreDataset): DatasetResult<ScoringMatrix> {
  const resolvedCore = core ?? (() => {
    const res = loadCoreDataset();
    return res.ok ? res.data : undefined;
  })();
  return validateScoringMatrix(rawScoringMatrix, resolvedCore);
}

/**
 * Lazily loads and validates a candidate's sourced `positions.json` static chunk.
 * Results are cached in-memory per candidate ID for instant repeat navigation.
 *
 * Args:
 *   candidateId: Canonical candidate identifier.
 *   core: Optional validated CoreDataset for referential checks.
 *
 * Returns:
 *   Promise resolving to `DatasetResult<CandidatePositionsFile>`.
 */
export async function loadCandidatePositions(
  candidateId: string,
  core?: CoreDataset,
): Promise<DatasetResult<CandidatePositionsFile>> {
  const cached = positionsCache.get(candidateId);
  if (cached) return cached;

  const modulePath = `./split/candidates/${candidateId}/positions.json`;
  const loader = positionModules[modulePath];
  if (!loader) {
    return {
      ok: false,
      error: `Aucune fiche de positions trouvée pour le candidat '${candidateId}'.`,
    };
  }

  try {
    const mod = await loader();
    const validated = validateCandidatePositions(mod.default ?? mod, core);
    if (validated.ok && validated.data.candidateId !== candidateId) {
      return {
        ok: false,
        error: `Incohérence candidateId dans positions.json (attendu '${candidateId}', reçu '${validated.data.candidateId}').`,
      };
    }
    if (validated.ok) {
      positionsCache.set(candidateId, validated);
    }
    return validated;
  } catch {
    return {
      ok: false,
      error: `Impossible de charger les positions locales du candidat '${candidateId}'.`,
    };
  }
}

/**
 * Lazily loads and validates a candidate's structured `program.json` static chunk.
 *
 * Args:
 *   candidateId: Canonical candidate identifier.
 *   core: Optional validated CoreDataset for URL enforcement.
 *
 * Returns:
 *   Promise resolving to `DatasetResult<CandidateProgramFile>`.
 */
export async function loadCandidateProgram(
  candidateId: string,
  core?: CoreDataset,
): Promise<DatasetResult<CandidateProgramFile>> {
  const cached = programCache.get(candidateId);
  if (cached) return cached;

  const modulePath = `./split/candidates/${candidateId}/program.json`;
  const loader = programModules[modulePath];
  if (!loader) {
    return {
      ok: false,
      error: `Aucun programme structuré trouvé pour le candidat '${candidateId}'.`,
    };
  }

  try {
    const mod = await loader();
    const validated = validateCandidateProgram(mod.default ?? mod, core);
    if (validated.ok && validated.data.candidateId !== candidateId) {
      return {
        ok: false,
        error: `Incohérence candidateId dans program.json (attendu '${candidateId}', reçu '${validated.data.candidateId}').`,
      };
    }
    if (validated.ok) {
      programCache.set(candidateId, validated);
    }
    return validated;
  } catch {
    return {
      ok: false,
      error: `Impossible de charger le programme local du candidat '${candidateId}'.`,
    };
  }
}
