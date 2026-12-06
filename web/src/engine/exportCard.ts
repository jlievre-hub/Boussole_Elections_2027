/**
 * Client-side summary card export engine (plain text, flat-color SVG, and
 * 1080×1350 social PNG rendered via HTML `<canvas>`).
 *
 * Strictly local: zero external fonts, zero network calls, zero CSS gradients.
 * Every color passed into SVG or canvas is validated against a strict color
 * regex to prevent attribute injection.
 */

import { getShareSiteLabel } from "../config/site";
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

export interface ShareCardOptions {
  anonymize?: boolean;
  datasetVersion?: string;
  isPilot?: boolean;
  siteLabel?: string;
}

export interface SharePngLayoutMetrics {
  width: number;
  height: number;
  top3HeadingY: number;
  top3StartY: number;
  top3RowStep: number;
  dividerAfterTop3Y: number;
  axesHeadingY: number;
  axesStartY: number;
  axisRowStep: number;
  trackOffsetY: number;
  trackHeight: number;
  maxTrackBottomY: number;
  footerDividerY: number;
  footerTextY: number;
}

const VALID_CSS_COLOR_REGEX = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))$/;

/**
 * Computes deterministic vertical layout coordinates for the 1080×1350 PNG card.
 *
 * Exported as a pure function so unit tests can assert that the lowest axis
 * track (`maxTrackBottomY`) always remains comfortably above `footerDividerY`.
 *
 * Args:
 *   anonymize: Whether candidate names are hidden (6-axis-only card).
 *   axisCount: Number of thematic axes (defaults to 6).
 *
 * Returns:
 *   Layout coordinates guaranteeing zero overlap with the card footer.
 */
export function computeSharePngLayoutMetrics(
  anonymize: boolean,
  axisCount = 6,
): SharePngLayoutMetrics {
  const width = 1080;
  const height = 1350;
  const footerDividerY = height - 118; // 1232
  const footerTextY = height - 74; // 1276
  const safeAxisCount = Math.max(1, axisCount);

  if (anonymize) {
    const axesHeadingY = 336;
    const axesStartY = 392;
    const axisRowStep = 124;
    const trackOffsetY = 14;
    const trackHeight = 20;
    const lastRowY = axesStartY + (safeAxisCount - 1) * axisRowStep;
    // Include pole labels drawn 58px below the last row baseline.
    const maxTrackBottomY = lastRowY + 64;

    return {
      width,
      height,
      top3HeadingY: 0,
      top3StartY: 0,
      top3RowStep: 0,
      dividerAfterTop3Y: 0,
      axesHeadingY,
      axesStartY,
      axisRowStep,
      trackOffsetY,
      trackHeight,
      maxTrackBottomY,
      footerDividerY,
      footerTextY,
    };
  }

  const top3HeadingY = 326;
  const top3StartY = 372;
  const top3RowStep = 94;
  const dividerAfterTop3Y = 660;
  const axesHeadingY = 696;
  const axesStartY = 740;
  const axisRowStep = 72;
  const trackOffsetY = 14;
  const trackHeight = 18;
  const lastRowY = axesStartY + (safeAxisCount - 1) * axisRowStep;
  const maxTrackBottomY = lastRowY + trackOffsetY + trackHeight;

  return {
    width,
    height,
    top3HeadingY,
    top3StartY,
    top3RowStep,
    dividerAfterTop3Y,
    axesHeadingY,
    axesStartY,
    axisRowStep,
    trackOffsetY,
    trackHeight,
    maxTrackBottomY,
    footerDividerY,
    footerTextY,
  };
}

/**
 * Validates a CSS color string before embedding it in SVG or canvas contexts.
 *
 * Args:
 *   value: Computed or caller-supplied CSS color string.
 *   fallback: Safe hardcoded hex fallback when `value` fails validation.
 *
 * Returns:
 *   Sanitized color string guaranteed to match hex or rgb(a) syntax.
 */
export function sanitizeCssColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  return VALID_CSS_COLOR_REGEX.test(trimmed) ? trimmed : fallback;
}

/**
 * Sanitizes an entire `ShareCardColors` palette with deterministic fallbacks.
 */
function sanitizeColors(colors: ShareCardColors): ShareCardColors {
  const safeBrand = sanitizeCssColor(colors.brand, "#4338ca");
  const safeAxis =
    colors.axisColors.length > 0
      ? colors.axisColors.map((c) => sanitizeCssColor(c, safeBrand))
      : [safeBrand];
  return {
    bg: sanitizeCssColor(colors.bg, "#f6f7fb"),
    surface: sanitizeCssColor(colors.surface, "#ffffff"),
    border: sanitizeCssColor(colors.border, "#d5d9e5"),
    text: sanitizeCssColor(colors.text, "#111827"),
    textMuted: sanitizeCssColor(colors.textMuted, "#4b5563"),
    textOnSolid: sanitizeCssColor(colors.textOnSolid, "#ffffff"),
    brand: safeBrand,
    axisColors: safeAxis,
  };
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
 * Truncates long labels with an ellipsis so candidate names never collide with scores.
 */
export function truncateLabel(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/**
 * Detects whether all ranked entries in the report belong to the pilot sample corpus.
 */
function detectPilotReport(report: ScoringReport, explicit?: boolean): boolean {
  if (typeof explicit === "boolean") return explicit;
  return (
    report.rankings.length > 0 &&
    report.rankings.every((r) => r.candidate.candidacyStatus === "pilot_sample")
  );
}

/**
 * Builds the concise dataset attribution footer string without hardcoded pilot labels.
 */
function buildFooterLine(report: ScoringReport, options: ShareCardOptions): string {
  const isPilot = detectPilotReport(report, options.isPilot);
  const versionSuffix = options.datasetVersion ? ` · Données ${options.datasetVersion}` : "";
  const corpusTag = isPilot ? " (échantillon pilote)" : "";
  const site = options.siteLabel ?? getShareSiteLabel();
  return `Boussole Présidentielle 2027${corpusTag}${versionSuffix} · ${site} · 100 % local`;
}

/**
 * Formats a concise plain-text summary suitable for clipboard copy or Web Share text.
 *
 * Args:
 *   report: Client-side scoring report.
 *   options: Optional anonymization flag, dataset version, and axes list.
 *
 * Returns:
 *   Multi-line French plain-text summary.
 */
export function buildSummaryText(
  report: ScoringReport,
  options: ShareCardOptions & { axes?: Axis[] } = {},
): string {
  const isPilot = detectPilotReport(report, options.isPilot);
  const site = options.siteLabel ?? getShareSiteLabel();
  const titleLine = isPilot
    ? "Boussole Présidentielle 2027 — Échantillon pilote"
    : "Boussole Présidentielle 2027";
  const scopeLine = `Basé sur ${report.answeredCount}/${report.totalDilemmas} situations · Calcul 100 % navigateur`;

  if (options.anonymize) {
    const axisLines = (options.axes ?? []).map((axis) => {
      const val = report.userAxes[axis.id];
      if (val === null) return `• ${axis.shortLabel} : non évalué`;
      const pole =
        val < 48 ? axis.leftPole : val > 52 ? axis.rightPole : "Équilibre";
      return `• ${axis.shortLabel} : ${pole}`;
    });
    return [
      titleLine,
      scopeLine,
      "Ma boussole 6 axes (noms masqués) :",
      ...axisLines,
      site,
    ].join("\n");
  }

  const top3 = report.rankings
    .filter((entry) => !entry.insufficientCoverage && entry.matchPct !== null)
    .slice(0, 3);
  const displayEntries = top3.length > 0 ? top3 : report.rankings.slice(0, 3);

  const summaryLine = displayEntries
    .map((entry) => {
      const pct = entry.matchPct !== null ? `${entry.matchPct} %` : "N/C";
      const tied = entry.isTied ? " ex æquo" : "";
      return `${entry.rank}. ${entry.candidate.name} (${pct}${tied})`;
    })
    .join(" · ");

  return [titleLine, scopeLine, `Top 3 : ${summaryLine}`, site].join("\n");
}

/**
 * Generates a standalone flat-color SVG summary card strictly client-side.
 *
 * Args:
 *   report: Client-side scoring report.
 *   axes: Thematic axes list.
 *   colors: Theme palette colors (validated before insertion).
 *   options: Optional anonymization, dataset version, and site label.
 *
 * Returns:
 *   Complete XML SVG markup string.
 */
export function buildShareCardSvg(
  report: ScoringReport,
  axes: Axis[],
  colors: ShareCardColors,
  options: ShareCardOptions = {},
): string {
  const safe = sanitizeColors(colors);
  const width = 720;
  const height = options.anonymize ? 490 : 450;
  const innerW = width - 32;
  const innerH = height - 32;
  const anonymize = Boolean(options.anonymize);

  const ranked = report.rankings.filter(
    (entry) => !entry.insufficientCoverage && entry.matchPct !== null,
  );
  const top3 = (ranked.length > 0 ? ranked : report.rankings).slice(0, 3);
  const topEntry = top3[0];
  const tiedSuffix = topEntry?.isTied ? " (ex æquo)" : "";

  const headline = anonymize
    ? "Ma boussole politique 6 axes"
    : topEntry
      ? truncateLabel(
          `Proximité #${topEntry.rank}${tiedSuffix} : ${topEntry.candidate.name}`,
          44,
        )
      : "Vos résultats Boussole 2027";

  const subtitle = anonymize
    ? `${report.answeredCount}/${report.totalDilemmas} situations traitées · Noms masqués`
    : topEntry
      ? `${report.answeredCount}/${report.totalDilemmas} situations traitées · ${
          topEntry.matchPct !== null ? `${topEntry.matchPct} %` : "N/C"
        } de proximité`
      : `${report.answeredCount}/${report.totalDilemmas} situations traitées`;

  const ribbonWidth = innerW / Math.max(axes.length, 1);
  const ribbonRects = axes
    .map((_, idx) => {
      const fill = safe.axisColors[idx % safe.axisColors.length] ?? safe.brand;
      return `<rect x="${(16 + idx * ribbonWidth).toFixed(2)}" y="16" width="${(ribbonWidth + 0.5).toFixed(2)}" height="12" fill="${escapeXml(fill)}" />`;
    })
    .join("\n    ");

  let bodyMarkup = "";
  if (anonymize) {
    bodyMarkup = axes
      .map((axis, idx) => {
        const y = 176 + idx * 44;
        const val = report.userAxes[axis.id];
        const accent = safe.axisColors[idx % safe.axisColors.length] ?? safe.brand;
        const trackX = 210;
        const trackW = 462;
        const poleText =
          val === null
            ? "Non évalué"
            : val < 48
              ? axis.leftPole
              : val > 52
                ? axis.rightPole
                : "Équilibre";
        let barMarkup = "";
        if (val !== null) {
          const clamped = Math.max(0, Math.min(100, val));
          const leftPct = clamped >= 48 && clamped <= 52 ? 49 : clamped > 52 ? 50 : clamped;
          const widthPct = clamped >= 48 && clamped <= 52 ? 2 : Math.abs(clamped - 50);
          const bx = trackX + (leftPct / 100) * trackW;
          const bw = Math.max(6, (widthPct / 100) * trackW);
          barMarkup = `<rect x="${bx.toFixed(1)}" y="${y - 9}" width="${bw.toFixed(1)}" height="12" rx="6" fill="${escapeXml(accent)}" />`;
        }
        return `
  <text x="48" y="${y}" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="${escapeXml(safe.text)}">${escapeXml(truncateLabel(axis.shortLabel, 18))}</text>
  <rect x="${trackX}" y="${y - 11}" width="${trackW}" height="16" rx="8" fill="${escapeXml(safe.bg)}" stroke="${escapeXml(safe.border)}" stroke-width="1" />
  <line x1="${trackX + trackW / 2}" y1="${y - 11}" x2="${trackX + trackW / 2}" y2="${y + 5}" stroke="${escapeXml(safe.border)}" stroke-width="1.5" />
  ${barMarkup}
  <text x="${trackX}" y="${y + 18}" font-family="system-ui, -apple-system, sans-serif" font-size="11" fill="${escapeXml(safe.textMuted)}">${escapeXml(truncateLabel(poleText, 48))}</text>`;
      })
      .join("\n");
  } else {
    bodyMarkup = top3
      .map((entry, idx) => {
        const y = 182 + idx * 70;
        const barMaxW = 624;
        const pct = entry.matchPct ?? 0;
        const barW =
          entry.matchPct === null ? 0 : Math.max(8, Math.round((pct / 100) * barMaxW));
        const pctLabel =
          entry.matchPct !== null
            ? `${entry.matchPct} %${entry.isTied ? " =" : ""}`
            : "N/C";
        const nameLabel = truncateLabel(
          `${entry.rank}. ${entry.candidate.name}`,
          44,
        );
        const coverage = `${entry.totalPositioned}/${report.totalDilemmas} situations traitées · ${entry.comparedCount} comparées`;

        return `
  <text x="48" y="${y}" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="${escapeXml(safe.text)}">${escapeXml(nameLabel)}</text>
  <text x="672" y="${y}" text-anchor="end" font-family="ui-monospace, monospace" font-size="16" font-weight="700" fill="${escapeXml(safe.brand)}">${escapeXml(pctLabel)}</text>
  <text x="48" y="${y + 18}" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="${escapeXml(safe.textMuted)}">${escapeXml(coverage)}</text>
  <rect x="48" y="${y + 26}" width="${barMaxW}" height="10" rx="5" fill="${escapeXml(safe.border)}" />
  ${barW > 0 ? `<rect x="48" y="${y + 26}" width="${barW}" height="10" rx="5" fill="${escapeXml(safe.brand)}" />` : ""}`;
      })
      .join("\n");
  }

  const footerText = buildFooterLine(report, options);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Carte résumé Boussole 2027">
  <defs>
    <clipPath id="boussole-card-clip">
      <rect x="16" y="16" width="${innerW}" height="${innerH}" rx="18" />
    </clipPath>
  </defs>
  <rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(safe.bg)}" />
  <rect x="16" y="16" width="${innerW}" height="${innerH}" rx="18" fill="${escapeXml(safe.surface)}" stroke="${escapeXml(safe.border)}" stroke-width="2" />
  <g clip-path="url(#boussole-card-clip)">
    ${ribbonRects}
  </g>
  <rect x="48" y="48" width="236" height="26" rx="13" fill="${escapeXml(safe.brand)}" />
  <text x="166" y="65" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" fill="${escapeXml(safe.textOnSolid)}">BOUSSOLE 2027 · RÉSULTATS</text>
  <text x="48" y="106" font-family="system-ui, -apple-system, sans-serif" font-size="23" font-weight="800" fill="${escapeXml(safe.text)}">${escapeXml(headline)}</text>
  <text x="48" y="132" font-family="system-ui, -apple-system, sans-serif" font-size="13" fill="${escapeXml(safe.textMuted)}">${escapeXml(subtitle)}</text>
  <line x1="48" y1="148" x2="672" y2="148" stroke="${escapeXml(safe.border)}" stroke-width="1" />
  ${bodyMarkup}
  <text x="48" y="${height - 34}" font-family="system-ui, -apple-system, sans-serif" font-size="11.5" fill="${escapeXml(safe.textMuted)}">${escapeXml(truncateLabel(footerText, 88))}</text>
</svg>`;
}

/**
 * Draws a rounded rectangle path onto a 2D canvas context.
 */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders a 1080×1350 social-ready flat-color PNG card strictly client-side via `<canvas>`.
 *
 * Uses `computeSharePngLayoutMetrics` so all rows stay strictly clear of the footer divider.
 *
 * Args:
 *   report: Client-side scoring report.
 *   axes: Thematic axes list.
 *   colors: Active theme colors (validated against hex/rgb regex).
 *   options: Optional anonymization, dataset version, and site label.
 *
 * Returns:
 *   Promise resolving to an `image/png` Blob ready for Web Share or download.
 */
export async function renderShareCardPngBlob(
  report: ScoringReport,
  axes: Axis[],
  colors: ShareCardColors,
  options: ShareCardOptions = {},
): Promise<Blob> {
  const safe = sanitizeColors(colors);
  const anonymize = Boolean(options.anonymize);
  const layout = computeSharePngLayoutMetrics(anonymize, axes.length);
  const { width, height } = layout;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contexte 2D Canvas indisponible dans ce navigateur.");
  }

  // Outer background
  ctx.fillStyle = safe.bg;
  ctx.fillRect(0, 0, width, height);

  // Inner rounded card
  const pad = 40;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 32);
  ctx.fillStyle = safe.surface;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = safe.border;
  ctx.stroke();

  // Clipped top 6-axis flat ribbon
  ctx.save();
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 32);
  ctx.clip();
  const segW = cardW / Math.max(axes.length, 1);
  axes.forEach((_, idx) => {
    ctx.fillStyle = safe.axisColors[idx % safe.axisColors.length] ?? safe.brand;
    ctx.fillRect(pad + idx * segW, pad, segW + 1, 22);
  });
  ctx.restore();

  // Top brand pill
  drawRoundedRect(ctx, 88, 92, 410, 44, 22);
  ctx.fillStyle = safe.brand;
  ctx.fill();
  ctx.fillStyle = safe.textOnSolid;
  ctx.font = "700 21px system-ui, -apple-system, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("BOUSSOLE 2027 · RÉSULTATS", 118, 114);

  const ranked = report.rankings.filter(
    (entry) => !entry.insufficientCoverage && entry.matchPct !== null,
  );
  const top3 = (ranked.length > 0 ? ranked : report.rankings).slice(0, 3);
  const topEntry = top3[0];
  const tiedSuffix = topEntry?.isTied ? " (ex æquo)" : "";

  // Headline & subtitle
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = safe.text;
  ctx.font = "800 40px system-ui, -apple-system, sans-serif";
  const headline = anonymize
    ? "Ma boussole politique 6 axes"
    : topEntry
      ? truncateLabel(
          `Proximité #${topEntry.rank}${tiedSuffix} : ${topEntry.candidate.name}`,
          36,
        )
      : "Mes résultats Boussole 2027";
  ctx.fillText(headline, 88, 204);

  ctx.fillStyle = safe.textMuted;
  ctx.font = "600 23px system-ui, -apple-system, sans-serif";
  const subtitle = anonymize
    ? `${report.answeredCount}/${report.totalDilemmas} situations traitées · Noms masqués`
    : topEntry
      ? `${report.answeredCount}/${report.totalDilemmas} situations traitées · ${
          topEntry.matchPct !== null ? `${topEntry.matchPct} %` : "N/C"
        } de proximité`
      : `${report.answeredCount}/${report.totalDilemmas} situations traitées`;
  ctx.fillText(subtitle, 88, 248);

  // Header divider
  ctx.fillStyle = safe.border;
  ctx.fillRect(88, 276, width - 176, 2);

  if (!anonymize) {
    ctx.fillStyle = safe.textMuted;
    ctx.font = "700 19px system-ui, -apple-system, sans-serif";
    ctx.fillText("CLASSEMENT DE PROXIMITÉ (TOP 3)", 88, layout.top3HeadingY);

    const barMaxW = width - 176;
    top3.forEach((entry, idx) => {
      const y = layout.top3StartY + idx * layout.top3RowStep;
      const nameStr = truncateLabel(`${entry.rank}. ${entry.candidate.name}`, 36);
      const pctStr =
        entry.matchPct !== null
          ? `${entry.matchPct} %${entry.isTied ? " ex æquo" : ""}`
          : "N/C";

      ctx.fillStyle = safe.text;
      ctx.font = "700 26px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(nameStr, 88, y);

      ctx.fillStyle = safe.brand;
      ctx.font = "700 26px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.fillText(pctStr, width - 88, y);
      ctx.textAlign = "left";

      ctx.fillStyle = safe.textMuted;
      ctx.font = "500 19px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${entry.totalPositioned}/${report.totalDilemmas} situations traitées · ${entry.comparedCount} comparées`,
        88,
        y + 27,
      );

      // Track + fill bar
      drawRoundedRect(ctx, 88, y + 40, barMaxW, 16, 8);
      ctx.fillStyle = safe.border;
      ctx.fill();

      if (entry.matchPct !== null) {
        const bw = Math.max(14, Math.round((entry.matchPct / 100) * barMaxW));
        drawRoundedRect(ctx, 88, y + 40, bw, 16, 8);
        ctx.fillStyle = safe.brand;
        ctx.fill();
      }
    });

    ctx.fillStyle = safe.border;
    ctx.fillRect(88, layout.dividerAfterTop3Y, width - 176, 2);
  }

  // 6-axis qualitative compass section
  ctx.fillStyle = safe.textMuted;
  ctx.font = "700 19px system-ui, -apple-system, sans-serif";
  ctx.fillText("MA BOUSSOLE THÉMATIQUE (6 AXES)", 88, layout.axesHeadingY);

  const trackX = 88;
  const trackW = width - 176;

  axes.forEach((axis, idx) => {
    const val = report.userAxes[axis.id];
    const accent = safe.axisColors[idx % safe.axisColors.length] ?? safe.brand;
    const y = layout.axesStartY + idx * layout.axisRowStep;

    ctx.fillStyle = safe.text;
    ctx.font = "700 21px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(axis.label, trackX, y);

    const statusLabel =
      val === null
        ? "Non évalué"
        : val < 48
          ? axis.leftPole
          : val > 52
            ? axis.rightPole
            : "Position d'équilibre";
    ctx.fillStyle = safe.textMuted;
    ctx.font = "600 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(truncateLabel(statusLabel, 34), width - 88, y);
    ctx.textAlign = "left";

    // Bipolar track
    const trackY = y + layout.trackOffsetY;
    drawRoundedRect(ctx, trackX, trackY, trackW, layout.trackHeight, layout.trackHeight / 2);
    ctx.fillStyle = safe.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = safe.border;
    ctx.stroke();

    // Center tick
    ctx.fillStyle = safe.border;
    ctx.fillRect(trackX + trackW / 2 - 1, trackY, 2, layout.trackHeight);

    if (val !== null) {
      const clamped = Math.max(0, Math.min(100, val));
      const leftPct = clamped >= 48 && clamped <= 52 ? 49 : clamped > 52 ? 50 : clamped;
      const widthPct = clamped >= 48 && clamped <= 52 ? 2 : Math.abs(clamped - 50);
      const bx = trackX + (leftPct / 100) * trackW;
      const bw = Math.max(12, (widthPct / 100) * trackW);
      drawRoundedRect(ctx, bx, trackY + 3, bw, layout.trackHeight - 6, (layout.trackHeight - 6) / 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    if (anonymize) {
      ctx.fillStyle = safe.textMuted;
      ctx.font = "500 17px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(truncateLabel(axis.leftPole, 32), trackX, y + 58);
      ctx.textAlign = "right";
      ctx.fillText(truncateLabel(axis.rightPole, 32), width - 88, y + 58);
      ctx.textAlign = "left";
    }
  });

  // Footer (guaranteed >= 100px below maxTrackBottomY)
  ctx.fillStyle = safe.border;
  ctx.fillRect(88, layout.footerDividerY, width - 176, 2);
  ctx.fillStyle = safe.textMuted;
  ctx.font = "600 19px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    truncateLabel(buildFooterLine(report, options), 74),
    88,
    layout.footerTextY,
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Impossible de générer l'image PNG localement."));
    }, "image/png");
  });
}
