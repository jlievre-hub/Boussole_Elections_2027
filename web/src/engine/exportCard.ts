import type { Axis, ScoringReport } from "../types/election";

export interface ShareCardColors {
  bg: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  textOnSolid: string;
  brand: string;
  axisColors: string[];
}

/**
 * Escapes XML special characters so dynamic French strings never break SVG markup.
 */
function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Formats a concise plain-text summary suitable for local clipboard copy.
 */
export function buildSummaryText(report: ScoringReport): string {
  const top3 = report.rankings
    .slice(0, 3)
    .map((entry, idx) => `${idx + 1}. ${entry.candidate.name} (${entry.matchPct} %)`)
    .join(" · ");

  return [
    `Boussole Présidentielle 2027 (Pilote)`,
    `Basé sur ${report.answeredCount}/${report.totalDilemmas} situations · Calcul 100 % navigateur`,
    `Top 3 : ${top3}`,
  ].join("\n");
}

/**
 * Generates a standalone, flat-color SVG summary card strictly client-side
 * (no gradients, no external fonts or network calls).
 */
export function buildShareCardSvg(
  report: ScoringReport,
  axes: Axis[],
  colors: ShareCardColors,
): string {
  const width = 720;
  const height = 430;
  const top3 = report.rankings.slice(0, 3);
  const topEntry = top3[0];
  const headline = topEntry
    ? `Proximité #1 : ${topEntry.candidate.name}`
    : "Vos résultats Boussole 2027";
  const subtitle = topEntry
    ? `${report.answeredCount}/${report.totalDilemmas} situations · ${topEntry.matchPct} % de proximité`
    : `${report.answeredCount}/${report.totalDilemmas} situations`;

  const ribbonWidth = width / Math.max(axes.length, 1);
  const ribbonRects = axes
    .map((_, idx) => {
      const fill = colors.axisColors[idx % colors.axisColors.length] ?? colors.brand;
      return `<rect x="${(idx * ribbonWidth).toFixed(1)}" y="0" width="${ribbonWidth.toFixed(1)}" height="12" fill="${escapeXml(fill)}" />`;
    })
    .join("\n  ");

  const rows = top3
    .map((entry, idx) => {
      const y = 178 + idx * 66;
      const barMaxW = 624;
      const barW = Math.max(8, Math.round((entry.matchPct / 100) * barMaxW));
      const coverage = `${entry.totalPositioned}/${report.totalDilemmas} thèmes traités`;

      return `
  <text x="48" y="${y}" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="${escapeXml(colors.text)}">${idx + 1}. ${escapeXml(entry.candidate.name)}</text>
  <text x="672" y="${y}" text-anchor="end" font-family="ui-monospace, monospace" font-size="16" font-weight="700" fill="${escapeXml(colors.brand)}">${entry.matchPct} %</text>
  <text x="48" y="${y + 18}" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="${escapeXml(colors.textMuted)}">${escapeXml(coverage)}</text>
  <rect x="48" y="${y + 26}" width="${barMaxW}" height="10" rx="5" fill="${escapeXml(colors.border)}" />
  <rect x="48" y="${y + 26}" width="${barW}" height="10" rx="5" fill="${escapeXml(colors.brand)}" />`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Carte résumé Boussole 2027">
  <rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(colors.bg)}" />
  <rect x="16" y="16" width="${width - 32}" height="${height - 32}" rx="18" fill="${escapeXml(colors.surface)}" stroke="${escapeXml(colors.border)}" stroke-width="2" />
  <g transform="translate(16, 16)">
    ${ribbonRects}
  </g>
  <rect x="48" y="48" width="230" height="26" rx="13" fill="${escapeXml(colors.brand)}" />
  <text x="163" y="65" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" fill="${escapeXml(colors.textOnSolid)}">BOUSSOLE 2027 · RÉSULTATS</text>
  <text x="48" y="106" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="800" fill="${escapeXml(colors.text)}">${escapeXml(headline)}</text>
  <text x="48" y="132" font-family="system-ui, -apple-system, sans-serif" font-size="13" fill="${escapeXml(colors.textMuted)}">${escapeXml(subtitle)}</text>
  <line x1="48" y1="148" x2="672" y2="148" stroke="${escapeXml(colors.border)}" stroke-width="1" />
  ${rows}
  <text x="48" y="392" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="${escapeXml(colors.textMuted)}">Boussole Présidentielle 2027 (Pilote) · Calcul 100 % local, zéro donnée envoyée.</text>
</svg>`;
}
