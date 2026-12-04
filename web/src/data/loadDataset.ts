import rawDataset from "./election-2027.json";
import type {
  AxisId,
  ConsistencyStatus,
  ElectionDataset,
  SourceType,
} from "../types/election";

const REQUIRED_AXES: readonly AxisId[] = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

const VALID_CONSISTENCY: readonly ConsistencyStatus[] = [
  "aligned",
  "nuanced",
  "contradiction",
  "unaddressed",
];

const VALID_SOURCE_TYPES: readonly SourceType[] = [
  "program",
  "vote",
  "interview",
  "bill",
];

export type DatasetLoadResult =
  | { ok: true; data: ElectionDataset }
  | { ok: false; error: string };

/**
 * Validates that a value is a finite number within [0, 100].
 */
function isScoreInRange(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

/**
 * Validates a SourcedClaim object so malformed JSON never crashes Results rendering.
 */
function validateClaim(claim: unknown, context: string): string | null {
  if (!claim || typeof claim !== "object") {
    return `Source manquante ou invalide (${context}).`;
  }
  const c = claim as Record<string, unknown>;
  for (const field of ["summary", "quote", "sourceTitle", "sourceDate"] as const) {
    if (typeof c[field] !== "string" || c[field].trim().length === 0) {
      return `Champ '${field}' manquant ou vide (${context}).`;
    }
  }
  if (!VALID_SOURCE_TYPES.includes(c.sourceType as SourceType)) {
    return `Type de source invalide (${context}).`;
  }
  return null;
}

/**
 * Validates the static JSON dataset against the domain schema so corrupted
 * edits fail cleanly with an explicit Error state instead of silent NaN scores.
 */
export function validateDataset(candidateData: unknown): DatasetLoadResult {
  if (!candidateData || typeof candidateData !== "object") {
    return { ok: false, error: "Le jeu de données JSON est vide ou mal formé." };
  }

  const data = candidateData as Partial<ElectionDataset>;
  if (!Array.isArray(data.axes) || data.axes.length !== REQUIRED_AXES.length) {
    return { ok: false, error: "Le jeu de données doit contenir exactement 6 axes thématiques." };
  }

  const axisSet = new Set(data.axes.map((a) => a.id));
  for (const requiredAxis of REQUIRED_AXES) {
    if (!axisSet.has(requiredAxis)) {
      return { ok: false, error: `Axe manquant dans le dataset : ${requiredAxis}.` };
    }
  }

  for (const axis of data.axes) {
    if (
      typeof axis.leftPole !== "string" ||
      axis.leftPole.trim().length === 0 ||
      typeof axis.rightPole !== "string" ||
      axis.rightPole.trim().length === 0
    ) {
      return {
        ok: false,
        error: `Pôles gauche/droite manquants ou vides pour l'axe : ${axis.id}.`,
      };
    }
  }

  if (!Array.isArray(data.dilemmas) || data.dilemmas.length === 0) {
    return { ok: false, error: "Aucune situation trouvée dans le dataset." };
  }

  const dilemmaOptionIds = new Map<string, Set<string>>();
  for (const dilemma of data.dilemmas) {
    if (dilemmaOptionIds.has(dilemma.id)) {
      return { ok: false, error: `Identifiant de situation dupliqué : ${dilemma.id}.` };
    }
    if (!axisSet.has(dilemma.axisId)) {
      return { ok: false, error: `Axe inconnu sur la situation ${dilemma.id}.` };
    }
    if (!Array.isArray(dilemma.options) || dilemma.options.length < 3) {
      return { ok: false, error: `La situation ${dilemma.id} doit proposer au moins 3 choix.` };
    }
    const optIds = new Set<string>();
    for (const opt of dilemma.options) {
      if (optIds.has(opt.id)) {
        return { ok: false, error: `Option dupliquée (${opt.id}) sur ${dilemma.id}.` };
      }
      for (const axis of REQUIRED_AXES) {
        if (!isScoreInRange(opt.axisWeights?.[axis])) {
          return {
            ok: false,
            error: `Poids d'axe invalide (${axis}) sur ${dilemma.id}/${opt.id}.`,
          };
        }
      }
      optIds.add(opt.id);
    }
    dilemmaOptionIds.set(dilemma.id, optIds);
  }

  if (!Array.isArray(data.candidates) || data.candidates.length === 0) {
    return { ok: false, error: "Aucun candidat pilote trouvé dans le dataset." };
  }

  for (const cand of data.candidates) {
    for (const axis of REQUIRED_AXES) {
      if (!isScoreInRange(cand.axes?.[axis])) {
        return { ok: false, error: `Score d'axe invalide (${axis}) pour ${cand.id}.` };
      }
    }
    for (const dilemma of data.dilemmas) {
      const pos = cand.positions?.[dilemma.id];
      if (!pos) {
        return {
          ok: false,
          error: `Position manquante pour ${cand.id} sur la situation ${dilemma.id}.`,
        };
      }
      if (!VALID_CONSISTENCY.includes(pos.consistency)) {
        return {
          ok: false,
          error: `Statut de cohérence invalide pour ${cand.id}/${dilemma.id}.`,
        };
      }
      const validOpts = dilemmaOptionIds.get(dilemma.id)!;
      if (pos.consistency === "unaddressed") {
        if (pos.primaryOptionId !== null) {
          return {
            ok: false,
            error: `Un sujet non positionné (${cand.id}/${dilemma.id}) doit avoir primaryOptionId à null.`,
          };
        }
        if (pos.optionScores && Object.keys(pos.optionScores).length > 0) {
          return {
            ok: false,
            error: `Un sujet non positionné (${cand.id}/${dilemma.id}) ne doit pas contenir de optionScores.`,
          };
        }
      } else {
        if (!pos.primaryOptionId || !validOpts.has(pos.primaryOptionId)) {
          return {
            ok: false,
            error: `Option principale invalide pour ${cand.id}/${dilemma.id}.`,
          };
        }
        for (const optId of validOpts) {
          if (!isScoreInRange(pos.optionScores?.[optId])) {
            return {
              ok: false,
              error: `Score d'option manquant/invalide (${optId}) pour ${cand.id}/${dilemma.id}.`,
            };
          }
        }
      }

      const promiseErr = validateClaim(pos.promise, `${cand.id}/${dilemma.id}.promise`);
      if (promiseErr) return { ok: false, error: promiseErr };
      const practiceErr = validateClaim(pos.practice, `${cand.id}/${dilemma.id}.practice`);
      if (practiceErr) return { ok: false, error: practiceErr };
    }
  }

  return { ok: true, data: data as ElectionDataset };
}

/**
 * Loads and validates the bundled static 2027 election dataset.
 */
export function loadBundledDataset(): DatasetLoadResult {
  return validateDataset(rawDataset);
}
