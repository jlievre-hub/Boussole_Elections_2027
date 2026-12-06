/**
 * Strict v2 schema, security, and 3-tier split dataset loader tests.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  isValidHttpsUrl,
  loadCandidatePositions,
  loadCandidateProgram,
  loadCoreDataset,
  loadScoringMatrix,
  validateCandidatePositions,
  validateCandidateProgram,
  validateCoreDataset,
  validateScoringMatrix,
} from "../data/loadDataset";
import type {
  CandidatePositionsFile,
  CandidateProgramFile,
  CoreDataset,
  ScoringMatrix,
} from "../types/election";

const SPLIT_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "data",
  "split",
);

describe("loadDataset & split v2 validation", () => {
  it("loads and validates bundled split core.json, scoring-matrix.json, and all candidate chunks", async () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;

    const core = coreRes.data;
    expect(core.schemaVersion).toBe("2");
    expect(core.axes).toHaveLength(6);
    expect(core.dilemmas).toHaveLength(30);
    expect(core.candidates.length).toBeGreaterThanOrEqual(6);

    for (const axis of core.axes) {
      const count = core.dilemmas.filter((d) => d.axisId === axis.id).length;
      expect(count).toBe(5);
      expect(axis.leftPole.trim().length).toBeGreaterThan(0);
      expect(axis.rightPole.trim().length).toBeGreaterThan(0);
      expect(axis.colorVar).toMatch(/^--[a-z0-9-]+$/);
    }

    for (const dilemma of core.dilemmas) {
      expect(dilemma.options.length).toBeGreaterThanOrEqual(3);
      for (const option of dilemma.options) {
        expect(option.label.length).toBeLessThanOrEqual(85);
      }
    }

    const matrixRes = loadScoringMatrix(core);
    expect(matrixRes.ok).toBe(true);

    // Verify every split candidate's Tier-2 positions.json and Tier-3 program.json chunks.
    for (const cand of core.candidates) {
      const posRes = await loadCandidatePositions(cand.id, core);
      expect(posRes.ok).toBe(true);
      if (posRes.ok) {
        expect(posRes.data.schemaVersion).toBe("2");
        expect(posRes.data.candidateId).toBe(cand.id);
      }

      const progRes = await loadCandidateProgram(cand.id, core);
      expect(progRes.ok).toBe(true);
      if (progRes.ok) {
        expect(progRes.data.schemaVersion).toBe("2");
        expect(progRes.data.candidateId).toBe(cand.id);
      }

      const diskPositions = JSON.parse(
        readFileSync(join(SPLIT_DIR, "candidates", cand.id, "positions.json"), "utf-8"),
      ) as unknown;
      expect(validateCandidatePositions(diskPositions, core).ok).toBe(true);

      const diskProgram = JSON.parse(
        readFileSync(join(SPLIT_DIR, "candidates", cand.id, "program.json"), "utf-8"),
      ) as unknown;
      expect(validateCandidateProgram(diskProgram, core).ok).toBe(true);
    }
  });

  it("enforces strict https:// URL validation and rejects unsafe schemes", () => {
    expect(isValidHttpsUrl("https://www.assemblee-nationale.fr/dyn/17/scrutins/1")).toBe(true);
    expect(isValidHttpsUrl("http://example.fr")).toBe(false);
    expect(isValidHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isValidHttpsUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isValidHttpsUrl("")).toBe(false);
    expect(isValidHttpsUrl(null)).toBe(false);
  });

  it("rejects non-https sourceUrl and archiveUrl in positions and programs", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const core = coreRes.data;
    const pilotId = core.candidates[0].id;

    const rawPos = JSON.parse(
      readFileSync(join(SPLIT_DIR, "candidates", pilotId, "positions.json"), "utf-8"),
    ) as CandidatePositionsFile;

    const badSourceUrlPos = structuredClone(rawPos);
    badSourceUrlPos.positions.d1.promises[0].sourceUrl = "http://insecure.example.fr/doc";
    expect(validateCandidatePositions(badSourceUrlPos, core).ok).toBe(false);

    const badArchiveUrlPos = structuredClone(rawPos);
    badArchiveUrlPos.positions.d1.promises[0].archiveUrl = "javascript:alert(1)";
    expect(validateCandidatePositions(badArchiveUrlPos, core).ok).toBe(false);

    // Non-pilot declared candidates MUST provide an https:// sourceUrl on every claim.
    const declaredCore: CoreDataset = structuredClone(core);
    declaredCore.candidates[0].candidacyStatus = "declared";
    const missingUrlPos = structuredClone(rawPos);
    delete missingUrlPos.positions.d1.promises[0].sourceUrl;
    expect(validateCandidatePositions(missingUrlPos, declaredCore).ok).toBe(false);

    const badProg: CandidateProgramFile = {
      schemaVersion: "2",
      candidateId: pilotId,
      measures: [
        {
          id: "m1",
          candidateId: pilotId,
          axisId: "services",
          subTheme: "Santé",
          title: "Mesure test",
          summary: "Résumé test",
          linkedDilemmaIds: ["d1"],
          sourceTitle: "Programme 2027",
          sourceUrl: "http://not-https.fr",
          status: "active",
        },
      ],
    };
    expect(validateCandidateProgram(badProg, core).ok).toBe(false);

    const badArchiveProg = structuredClone(badProg);
    badArchiveProg.measures[0].sourceUrl = "https://valid.example.fr";
    badArchiveProg.measures[0].archiveUrl = "http://web.archive.org/save/example";
    expect(validateCandidateProgram(badArchiveProg, core).ok).toBe(false);
  });

  it("rejects invalid colorVar values not matching ^--[a-z0-9-]+$", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;

    for (const badColorVar of ["red", "--Invalid_Upper", "rgb(1,2,3)", "--", "axis-services"]) {
      const broken = structuredClone(coreRes.data);
      broken.axes[0].colorVar = badColorVar;
      const res = validateCoreDataset(broken);
      expect(res.ok).toBe(false);
    }
  });

  it("rejects duplicate axis, dilemma, option, party, candidate, and measure IDs", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const base = coreRes.data;

    const dupAxis = structuredClone(base);
    dupAxis.axes[1].id = dupAxis.axes[0].id;
    expect(validateCoreDataset(dupAxis).ok).toBe(false);

    const dupDilemma = structuredClone(base);
    dupDilemma.dilemmas[1].id = dupDilemma.dilemmas[0].id;
    expect(validateCoreDataset(dupDilemma).ok).toBe(false);

    const dupOption = structuredClone(base);
    dupOption.dilemmas[0].options[1].id = dupOption.dilemmas[0].options[0].id;
    expect(validateCoreDataset(dupOption).ok).toBe(false);

    const dupParty = structuredClone(base);
    dupParty.parties[1].id = dupParty.parties[0].id;
    expect(validateCoreDataset(dupParty).ok).toBe(false);

    const dupCand = structuredClone(base);
    dupCand.candidates[1].id = dupCand.candidates[0].id;
    expect(validateCoreDataset(dupCand).ok).toBe(false);

    const dupSlug = structuredClone(base);
    dupSlug.candidates[1].slug = dupSlug.candidates[0].slug;
    expect(validateCoreDataset(dupSlug).ok).toBe(false);

    const dupMeasure: CandidateProgramFile = {
      schemaVersion: "2",
      candidateId: base.candidates[0].id,
      measures: [
        {
          id: "dup-m",
          candidateId: base.candidates[0].id,
          axisId: "services",
          subTheme: "Santé",
          title: "Mesure A",
          summary: "Résumé A",
          linkedDilemmaIds: ["d1"],
          sourceTitle: "Programme",
          sourceUrl: "https://example.fr/a",
          status: "active",
        },
        {
          id: "dup-m",
          candidateId: base.candidates[0].id,
          axisId: "ecologie",
          subTheme: "Énergie",
          title: "Mesure B",
          summary: "Résumé B",
          linkedDilemmaIds: ["d2"],
          sourceTitle: "Programme",
          sourceUrl: "https://example.fr/b",
          status: "active",
        },
      ],
    };
    expect(validateCandidateProgram(dupMeasure, base).ok).toBe(false);
  });

  it("rejects out-of-range scores and invalid positioned optionScores invariants", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const core = coreRes.data;

    const matrixRes = loadScoringMatrix(core);
    expect(matrixRes.ok).toBe(true);
    if (!matrixRes.ok) return;
    const matrix = matrixRes.data;

    // Out-of-range option axisWeights
    const badWeight = structuredClone(core);
    badWeight.dilemmas[0].options[0].axisWeights.services = 101;
    expect(validateCoreDataset(badWeight).ok).toBe(false);

    const negCandAxis = structuredClone(core);
    negCandAxis.candidates[0].axes.services = -1;
    expect(validateCoreDataset(negCandAxis).ok).toBe(false);

    // Out-of-range optionScores in ScoringMatrix
    const badMatrixScore: ScoringMatrix = structuredClone(matrix);
    const firstCandId = core.candidates[0].id;
    badMatrixScore.entries[firstCandId].d1.optionScores.d1_o2 = 105;
    expect(validateScoringMatrix(badMatrixScore, core).ok).toBe(false);

    // primaryOptionId score != 100 in ScoringMatrix
    const non100Primary: ScoringMatrix = structuredClone(matrix);
    const primaryOpt = non100Primary.entries[firstCandId].d1.primaryOptionId!;
    non100Primary.entries[firstCandId].d1.optionScores[primaryOpt] = 85;
    expect(validateScoringMatrix(non100Primary, core).ok).toBe(false);

    // Out-of-range optionScores in CandidatePositionsFile
    const rawPos = JSON.parse(
      readFileSync(join(SPLIT_DIR, "candidates", firstCandId, "positions.json"), "utf-8"),
    ) as CandidatePositionsFile;
    const badPosScore = structuredClone(rawPos);
    badPosScore.positions.d1.optionScores.d1_o1 = -10;
    expect(validateCandidatePositions(badPosScore, core).ok).toBe(false);
  });
});
