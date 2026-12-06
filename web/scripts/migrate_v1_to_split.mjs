#!/usr/bin/env node
/**
 * Migrates the legacy v1 monolithic dataset (`web/src/data/election-2027.json`)
 * into the v2 3-tier static split architecture (`web/src/data/split/`).
 *
 * Responsibilities:
 * - Produces `manifest.json`, `core.json`, `scoring-matrix.json`, and per-candidate
 *   `candidates/<id>/positions.json` and `candidates/<id>/program.json`.
 * - Maps v1 `"contradiction"` -> `"gap_detected"` and v1 `"unaddressed"` ->
 *   `stanceStatus: "pending_program"` + `consistency: "no_parliamentary_record"`.
 * - Recalibrates `optionScores` via exact max-distance normalization on `dilemma.axisId`.
 * - Derives `candidate.axes` strictly from positioned `primaryOptionId` choices.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = resolve(__dirname, "..");
const SOURCE_PATH = resolve(WEB_DIR, "src/data/election-2027.json");
const SPLIT_DIR = resolve(WEB_DIR, "src/data/split");

const SCHEMA_VERSION = "2";
const DATASET_VERSION = "2027.0-pilot.1";
const GENERATED_AT = "2026-12-06";
const PERIOD_ANALYZED = "2022–2027";

const AXIS_IDS = [
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
];

const PILOT_PARTY_META = {
  "gauche-rupture": {
    id: "party-gauche-rupture",
    name: "Bloc Gauche de Rupture (Pilote)",
    acronym: "BGR",
    colorHex: "#b91c1c",
  },
  "ecolo-social": {
    id: "party-ecolo-social",
    name: "Bloc Écologiste & Social-Démocrate (Pilote)",
    acronym: "BESD",
    colorHex: "#047857",
  },
  "central-ref": {
    id: "party-central-ref",
    name: "Bloc Central Réformateur (Pilote)",
    acronym: "BCR",
    colorHex: "#d97706",
  },
  "droite-rep": {
    id: "party-droite-rep",
    name: "Bloc Droite Républicaine (Pilote)",
    acronym: "BDR",
    colorHex: "#1d4ed8",
  },
  "souverainiste-nat": {
    id: "party-souverainiste-nat",
    name: "Bloc National & Souverainiste (Pilote)",
    acronym: "BNS",
    colorHex: "#1e3a8a",
  },
  "territoires-indep": {
    id: "party-territoires-indep",
    name: "Bloc Territoires & Indépendants (Pilote)",
    acronym: "BTI",
    colorHex: "#0f766e",
  },
};

/**
 * Computes unbiased option proximity scores on `dilemma.axisId` using
 * max-distance normalization so every position spans [0, 100].
 *
 * Args:
 *   dilemma: Dilemma object containing `axisId` and `options`.
 *   primaryOptionId: Chosen option ID for the candidate.
 *
 * Returns:
 *   Map of optionId -> normalized integer score in [0, 100].
 */
function computeOptionScoresForPosition(dilemma, primaryOptionId) {
  const chosen = dilemma.options.find((opt) => opt.id === primaryOptionId);
  if (!chosen) return {};

  const axis = dilemma.axisId;
  const wc = chosen.axisWeights[axis];
  let maxDist = 0;
  for (const opt of dilemma.options) {
    const dist = Math.abs(opt.axisWeights[axis] - wc);
    if (dist > maxDist) maxDist = dist;
  }

  const scores = {};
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
 * Derives a candidate's 6-axis coordinates strictly from positioned dilemmas
 * belonging to each axis, returning null when no positioned dilemma exists.
 *
 * Args:
 *   dilemmas: Full list of dilemmas.
 *   positions: Candidate's v2 positions keyed by dilemma ID.
 *
 * Returns:
 *   Record mapping each AxisId to a rounded [0, 100] coordinate or null.
 */
function computeCandidateAxes(dilemmas, positions) {
  const axes = {};
  for (const axisId of AXIS_IDS) {
    let sum = 0;
    let count = 0;
    for (const dilemma of dilemmas) {
      if (dilemma.axisId !== axisId) continue;
      const pos = positions[dilemma.id];
      if (!pos || !pos.primaryOptionId) continue;
      const opt = dilemma.options.find((o) => o.id === pos.primaryOptionId);
      if (!opt) continue;
      sum += opt.axisWeights[axisId];
      count += 1;
    }
    axes[axisId] = count > 0 ? Math.round(sum / count) : null;
  }
  return axes;
}

/**
 * Writes formatted JSON with trailing newline and ensures parent directories exist.
 */
function writeJson(filePath, payload) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf-8");
}

function main() {
  const legacy = JSON.parse(readFileSync(SOURCE_PATH, "utf-8"));
  const dilemmasById = new Map(legacy.dilemmas.map((d) => [d.id, d]));

  const parties = [];
  const candidateIndex = [];
  const matrixEntries = {};

  for (const cand of legacy.candidates) {
    const party = PILOT_PARTY_META[cand.id] ?? {
      id: `party-${cand.id}`,
      name: `${cand.name} (Pilote)`,
      acronym: cand.shortName.slice(0, 4).toUpperCase(),
      colorHex: "#4f46e5",
    };
    parties.push(party);

    const v2Positions = {};
    const candMatrix = {};
    const sampleMeasures = [];
    let positionedCount = 0;
    let withParliamentaryRecord = 0;
    let gapDetectedCount = 0;

    for (const dilemma of legacy.dilemmas) {
      const oldPos = cand.positions[dilemma.id];
      const isUnaddressed =
        !oldPos || oldPos.consistency === "unaddressed" || !oldPos.primaryOptionId;

      if (isUnaddressed) {
        const absenceParts = [];
        if (oldPos?.promise?.summary) absenceParts.push(oldPos.promise.summary);
        if (oldPos?.practice?.summary) absenceParts.push(oldPos.practice.summary);

        const pos = {
          dilemmaId: dilemma.id,
          stanceStatus: "pending_program",
          primaryOptionId: null,
          optionScores: {},
          promises: [],
          practices: [],
          absenceNote:
            absenceParts.join(" ") ||
            "Position non encore arrêtée dans le corpus pilote pré-campagne.",
          consistency: "no_parliamentary_record",
          confidence: "low",
          lastVerifiedAt: GENERATED_AT,
        };
        v2Positions[dilemma.id] = pos;
        candMatrix[dilemma.id] = {
          stanceStatus: pos.stanceStatus,
          primaryOptionId: null,
          optionScores: {},
          consistency: pos.consistency,
          confidence: pos.confidence,
        };
        continue;
      }

      const mappedConsistency =
        oldPos.consistency === "contradiction" ? "gap_detected" : oldPos.consistency;
      const normalizedScores = computeOptionScoresForPosition(
        dilemma,
        oldPos.primaryOptionId,
      );

      const pos = {
        dilemmaId: dilemma.id,
        stanceStatus: "positioned",
        primaryOptionId: oldPos.primaryOptionId,
        optionScores: normalizedScores,
        promises: [oldPos.promise],
        practices: [oldPos.practice],
        consistency: mappedConsistency,
        confidence: "medium",
        lastVerifiedAt: GENERATED_AT,
      };
      v2Positions[dilemma.id] = pos;
      candMatrix[dilemma.id] = {
        stanceStatus: pos.stanceStatus,
        primaryOptionId: pos.primaryOptionId,
        optionScores: pos.optionScores,
        consistency: pos.consistency,
        confidence: pos.confidence,
      };

      positionedCount += 1;
      if (mappedConsistency !== "no_parliamentary_record") {
        withParliamentaryRecord += 1;
      }
      if (mappedConsistency === "gap_detected") {
        gapDetectedCount += 1;
      }

      // Derive one representative pilot measure per axis for program exploration.
      const axisAlreadyCovered = sampleMeasures.some((m) => m.axisId === dilemma.axisId);
      if (!axisAlreadyCovered && oldPos.promise) {
        sampleMeasures.push({
          id: `${cand.id}-${dilemma.id}`,
          candidateId: cand.id,
          partyId: party.id,
          axisId: dilemma.axisId,
          subTheme: dilemma.themeLabel,
          title: dilemma.title,
          summary: oldPos.promise.summary,
          linkedDilemmaIds: [dilemma.id],
          sourceTitle: oldPos.promise.sourceTitle,
          ...(oldPos.promise.sourceUrl ? { sourceUrl: oldPos.promise.sourceUrl } : {}),
          status: "active",
        });
      }
    }

    const derivedAxes = computeCandidateAxes(legacy.dilemmas, v2Positions);

    candidateIndex.push({
      id: cand.id,
      slug: cand.id,
      name: cand.name,
      shortName: cand.shortName,
      partyId: party.id,
      candidacyStatus: "pilot_sample",
      statusLabel: cand.statusLabel,
      tagline: cand.tagline,
      axes: derivedAxes,
      coverageStats: {
        positionedCount,
        totalDilemmas: legacy.dilemmas.length,
        withParliamentaryRecord,
        gapDetectedCount,
      },
      lastVerifiedAt: GENERATED_AT,
    });

    matrixEntries[cand.id] = candMatrix;

    writeJson(resolve(SPLIT_DIR, `candidates/${cand.id}/positions.json`), {
      schemaVersion: SCHEMA_VERSION,
      candidateId: cand.id,
      positions: v2Positions,
    });

    writeJson(resolve(SPLIT_DIR, `candidates/${cand.id}/program.json`), {
      schemaVersion: SCHEMA_VERSION,
      candidateId: cand.id,
      measures: sampleMeasures,
    });
  }

  writeJson(resolve(SPLIT_DIR, "manifest.json"), {
    schemaVersion: SCHEMA_VERSION,
    datasetVersion: DATASET_VERSION,
    generatedAt: GENERATED_AT,
    periodAnalyzed: PERIOD_ANALYZED,
    candidateIds: candidateIndex.map((c) => c.id),
  });

  writeJson(resolve(SPLIT_DIR, "core.json"), {
    schemaVersion: SCHEMA_VERSION,
    version: DATASET_VERSION,
    generatedAt: GENERATED_AT,
    periodAnalyzed: PERIOD_ANALYZED,
    disclaimer: legacy.disclaimer,
    axes: legacy.axes,
    dilemmas: legacy.dilemmas,
    parties,
    candidates: candidateIndex,
  });

  writeJson(resolve(SPLIT_DIR, "scoring-matrix.json"), {
    schemaVersion: SCHEMA_VERSION,
    version: DATASET_VERSION,
    entries: matrixEntries,
  });

  console.log(
    `Migrated ${dilemmasById.size} dilemmas and ${candidateIndex.length} candidates to ${SPLIT_DIR}`,
  );
}

main();
