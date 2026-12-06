/**
 * Tests for client-side share card generation, SVG ribbon clipping,
 * CSS color sanitization, and anonymization mode.
 */

import { describe, expect, it } from "vitest";
import { loadCoreDataset, loadScoringMatrix } from "../data/loadDataset";
import {
  buildShareCardSvg,
  buildSummaryText,
  computeSharePngLayoutMetrics,
  sanitizeCssColor,
  type ShareCardColors,
} from "../engine/exportCard";
import { computeScoringReport } from "../engine/scoring";

const SAFE_COLORS: ShareCardColors = {
  bg: "#f6f7fb",
  surface: "#ffffff",
  border: "#d5d9e5",
  text: "#111827",
  textMuted: "#4b5563",
  textOnSolid: "#ffffff",
  brand: "#4338ca",
  axisColors: ["#be185d", "#046c4e", "#9a4508", "#4338ca", "#0b647d", "#b53808"],
};

describe("exportCard", () => {
  it("builds plain-text summary and clipped SVG card with 'situations traitées' wording", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const matrixRes = loadScoringMatrix(coreRes.data);
    expect(matrixRes.ok).toBe(true);
    if (!matrixRes.ok) return;

    const report = computeScoringReport(coreRes.data, matrixRes.data, {
      d1: "d1_o2",
      d2: "d2_o1",
    });

    const summary = buildSummaryText(report);
    expect(summary).toContain("Boussole Présidentielle 2027");
    expect(summary).toContain("2/30 situations");
    expect(summary).not.toMatch(/Archétype|EXPL|ASOL|PRGV|BREF|PSOU|TERR|EQCI/);

    const svg = buildShareCardSvg(report, coreRes.data.axes, SAFE_COLORS);
    expect(svg).toContain("<svg");
    expect(svg).toContain('width="720"');
    expect(svg).toContain("BOUSSOLE 2027 · RÉSULTATS");
    expect(svg).toContain("situations traitées");
    expect(svg).not.toContain("linear-gradient");

    // Verify the SVG top ribbon uses clipPath sized exactly to inner card width (720 - 32 = 688).
    const cardWidth = 720;
    const maxInnerWidth = cardWidth - 32;
    expect(svg).toContain(`<clipPath id="boussole-card-clip">`);
    expect(svg).toContain(`width="${maxInnerWidth}"`);

    const ribbonMatch = svg.match(
      /<g clip-path="url\(#boussole-card-clip\)">([\s\S]*?)<\/g>/,
    );
    expect(ribbonMatch).not.toBeNull();
    const ribbonWidths = Array.from(
      ribbonMatch![1].matchAll(/width="([0-9.]+)"/g),
    ).map((m) => Number(m[1]));
    expect(ribbonWidths).toHaveLength(coreRes.data.axes.length);
    for (const segWidth of ribbonWidths) {
      expect(segWidth).toBeGreaterThan(0);
      expect(segWidth).toBeLessThanOrEqual(maxInnerWidth);
    }
  });

  it("sanitizes invalid CSS colors safely and prevents SVG attribute injection", () => {
    expect(sanitizeCssColor("#4338ca", "#000000")).toBe("#4338ca");
    expect(sanitizeCssColor("rgb(10, 20, 30)", "#000000")).toBe("rgb(10, 20, 30)");
    expect(sanitizeCssColor("rgba(10, 20, 30, 0.8)", "#000000")).toBe("rgba(10, 20, 30, 0.8)");

    for (const malicious of [
      'red" onclick="alert(1)',
      "url(https://evil.example)",
      "javascript:alert(1)",
      "expression(alert(1))",
      "var(--untrusted)",
    ]) {
      expect(sanitizeCssColor(malicious, "#4338ca")).toBe("#4338ca");
    }

    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const matrixRes = loadScoringMatrix(coreRes.data);
    expect(matrixRes.ok).toBe(true);
    if (!matrixRes.ok) return;

    const report = computeScoringReport(coreRes.data, matrixRes.data, { d1: "d1_o1" });
    const untrustedPalette: ShareCardColors = {
      bg: 'red" onclick="alert(1)',
      surface: "javascript:alert(1)",
      border: "url(https://evil.com)",
      text: "expression(1)",
      textMuted: "invalid",
      textOnSolid: "<script>",
      brand: "not-a-color",
      axisColors: ['"bad"', "rgb(1, 2, 3)"],
    };

    const svg = buildShareCardSvg(report, coreRes.data.axes, untrustedPalette);
    expect(svg).not.toContain("onclick");
    expect(svg).not.toContain("javascript:");
    expect(svg).not.toContain("evil.com");
    expect(svg).not.toContain("expression(");
    expect(svg).toContain("#4338ca");
    expect(svg).toContain("rgb(1, 2, 3)");
  });

  it("keeps 1080x1350 PNG tracks well above the footer divider in both normal and anonymize modes", () => {
    const standard = computeSharePngLayoutMetrics(false, 6);
    expect(standard.maxTrackBottomY).toBeLessThan(standard.footerDividerY - 16);

    const anonymized = computeSharePngLayoutMetrics(true, 6);
    expect(anonymized.maxTrackBottomY).toBeLessThan(anonymized.footerDividerY - 16);
  });

  it("includes 'ex æquo' in the #1 SVG headline when topEntry.isTied is true", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const matrixRes = loadScoringMatrix(coreRes.data);
    expect(matrixRes.ok).toBe(true);
    if (!matrixRes.ok) return;

    const report = computeScoringReport(coreRes.data, matrixRes.data, { d1: "d1_o1" });
    const tiedReport = {
      ...report,
      rankings: report.rankings.map((entry, idx) =>
        idx <= 1 ? { ...entry, rank: 1, isTied: true, matchPct: 80, insufficientCoverage: false } : entry,
      ),
    };

    const svg = buildShareCardSvg(tiedReport, coreRes.data.axes, SAFE_COLORS);
    expect(svg).toContain("ex æquo");
  });

  it("hides all candidate names in anonymize mode for both plain text and SVG", () => {
    const coreRes = loadCoreDataset();
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;
    const matrixRes = loadScoringMatrix(coreRes.data);
    expect(matrixRes.ok).toBe(true);
    if (!matrixRes.ok) return;

    const report = computeScoringReport(coreRes.data, matrixRes.data, {
      d1: "d1_o1",
      d2: "d2_o2",
    });

    const anonText = buildSummaryText(report, {
      anonymize: true,
      axes: coreRes.data.axes,
    });
    expect(anonText).toContain("noms masqués");

    const anonSvg = buildShareCardSvg(report, coreRes.data.axes, SAFE_COLORS, {
      anonymize: true,
    });
    expect(anonSvg).toContain("situations traitées");
    expect(anonSvg).toContain("Noms masqués");

    for (const cand of coreRes.data.candidates) {
      expect(anonText).not.toContain(cand.name);
      expect(anonSvg).not.toContain(cand.name);
    }
  });
});
