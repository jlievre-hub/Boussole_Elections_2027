/**
 * Client-side summary card preview and viral sharing dialog.
 *
 * Supports:
 * - 1080×1350 client-side PNG rendering via `<canvas>` using active light/dark computed colors
 * - Native `navigator.share({ files: [pngFile], text })` with automatic PNG download fallback
 * - Optional name anonymization ("partager uniquement ma boussole 6 axes")
 * - Plain-text copy and standalone SVG download
 * - Permanently mounted `role="status" aria-live="polite"` announcement region with semantic tones
 */

import { useEffect, useRef, useState } from "react";
import { getShareSiteLabel } from "../../config/site";
import {
  buildShareCardSvg,
  buildSummaryText,
  renderShareCardPngBlob,
  sanitizeCssColor,
  type ShareCardColors,
} from "../../engine/exportCard";
import { getThemeDefinition, type ThemeId } from "../../styles/themes";
import type { Axis, ScoringReport } from "../../types/election";
import { AxisRibbon } from "./AxisRibbon";
import { isDialogBackdropClick } from "./dialogUtils";

interface ShareCardDialogProps {
  open: boolean;
  onClose: () => void;
  report: ScoringReport;
  axes: Axis[];
  themeId: ThemeId;
  datasetVersion?: string;
}

/**
 * Triggers a local file download and defers object URL revocation by 1 second
 * so mobile Safari and slower browsers finish reading the blob cleanly.
 */
function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Reads and validates active CSS theme tokens (including dark-mode computed
 * `--axis-*` custom properties) from `document.documentElement`.
 */
function resolveActiveColors(themeId: ThemeId, axes: Axis[]): ShareCardColors {
  const theme = getThemeDefinition(themeId);
  const styles = getComputedStyle(document.documentElement);
  const resolvedAxes = axes.map((axis, idx) => {
    const fallback = theme.axisHexes[idx % theme.axisHexes.length] ?? theme.brandHex;
    const computed = styles.getPropertyValue(axis.colorVar);
    return sanitizeCssColor(computed, fallback);
  });

  return {
    bg: sanitizeCssColor(styles.getPropertyValue("--bg"), "#f6f7fb"),
    surface: sanitizeCssColor(styles.getPropertyValue("--surface"), "#ffffff"),
    border: sanitizeCssColor(styles.getPropertyValue("--border"), "#d5d9e5"),
    text: sanitizeCssColor(styles.getPropertyValue("--text"), "#111827"),
    textMuted: sanitizeCssColor(styles.getPropertyValue("--text-muted"), "#4b5563"),
    textOnSolid: sanitizeCssColor(styles.getPropertyValue("--text-on-solid"), "#ffffff"),
    brand: sanitizeCssColor(styles.getPropertyValue("--brand"), theme.brandHex),
    axisColors:
      resolvedAxes.length > 0
        ? resolvedAxes
        : theme.axisHexes.map((hex) => sanitizeCssColor(hex, theme.brandHex)),
  };
}

/**
 * Modal dialog previewing and exporting the user's local summary card.
 */
export function ShareCardDialog({
  open,
  onClose,
  report,
  axes,
  themeId,
  datasetVersion,
}: ShareCardDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [anonymize, setAnonymize] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "success" | "error" }>({
    text: "",
    tone: "success",
  });
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setFeedback({ text: "", tone: "success" });
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const ranked = report.rankings.filter(
    (entry) => !entry.insufficientCoverage && entry.matchPct !== null,
  );
  const top3 = (ranked.length > 0 ? ranked : report.rankings).slice(0, 3);
  const shareOptions = {
    anonymize,
    datasetVersion,
    siteLabel: getShareSiteLabel(),
  };

  function handleCopy() {
    const text = buildSummaryText(report, { ...shareOptions, axes });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() =>
          setFeedback({ text: "Résumé copié dans le presse-papiers.", tone: "success" }),
        )
        .catch(() =>
          setFeedback({
            text: "Impossible d'accéder au presse-papiers.",
            tone: "error",
          }),
        );
    } else {
      setFeedback({
        text: "Copie automatique indisponible sur ce navigateur.",
        tone: "error",
      });
    }
  }

  async function handleShareImage() {
    setIsExporting(true);
    try {
      const colors = resolveActiveColors(themeId, axes);
      const blob = await renderShareCardPngBlob(report, axes, colors, shareOptions);
      const filename = anonymize
        ? "boussole-2027-ma-boussole.png"
        : "boussole-2027-resultats.png";
      const pngFile = new File([blob], filename, { type: "image/png" });
      const text = buildSummaryText(report, { ...shareOptions, axes });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [pngFile] }))) {
        await nav.share({
          files: [pngFile],
          title: "Boussole Présidentielle 2027",
          text,
        });
        setFeedback({ text: "Image partagée depuis votre appareil.", tone: "success" });
      } else {
        triggerBlobDownload(blob, filename);
        setFeedback({
          text: "Image PNG (1080×1350) téléchargée localement.",
          tone: "success",
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setFeedback({ text: "Partage annulé.", tone: "success" });
      } else {
        setFeedback({
          text: "Échec de génération de l'image PNG sur ce navigateur.",
          tone: "error",
        });
      }
    } finally {
      setIsExporting(false);
    }
  }

  async function handleDownloadPng() {
    setIsExporting(true);
    try {
      const colors = resolveActiveColors(themeId, axes);
      const blob = await renderShareCardPngBlob(report, axes, colors, shareOptions);
      const filename = anonymize
        ? "boussole-2027-ma-boussole.png"
        : "boussole-2027-resultats.png";
      triggerBlobDownload(blob, filename);
      setFeedback({
        text: "Image PNG (1080×1350) téléchargée localement.",
        tone: "success",
      });
    } catch {
      setFeedback({
        text: "Impossible de générer l'image PNG sur ce navigateur.",
        tone: "error",
      });
    } finally {
      setIsExporting(false);
    }
  }

  function handleDownloadSvg() {
    const colors = resolveActiveColors(themeId, axes);
    const svgContent = buildShareCardSvg(report, axes, colors, shareOptions);
    const blob = new Blob([svgContent], { type: "image/svg+xml;charset=utf-8" });
    const filename = anonymize
      ? "boussole-2027-ma-boussole.svg"
      : "boussole-2027-resultats.svg";
    triggerBlobDownload(blob, filename);
    setFeedback({ text: "Carte SVG téléchargée localement.", tone: "success" });
  }

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="share-dialog-title"
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={onClose}
      onClick={(e) => {
        if (isDialogBackdropClick(e)) onClose();
      }}
    >
      <div className="card" style={{ border: "none" }}>
        <AxisRibbon axes={axes} />
        <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.75rem" }}>
            <div>
              <span className="pill pill-solid">Boussole 2027 · Carte résumé</span>
              <h2 id="share-dialog-title" style={{ margin: "0.5rem 0 0.15rem", fontSize: "1.15rem", fontWeight: 800 }}>
                {anonymize ? "Ma boussole 6 axes" : "Mes résultats comparatifs"}
              </h2>
              <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Basé sur {report.answeredCount}/{report.totalDilemmas} situations traitées · Format 1080×1350
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Fermer
            </button>
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.55rem",
              fontSize: "0.84rem",
              fontWeight: 600,
              cursor: "pointer",
              padding: "0.55rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "var(--border-width) solid var(--border)",
              backgroundColor: "var(--surface-subtle)",
            }}
          >
            <input
              type="checkbox"
              checked={anonymize}
              onChange={(e) => setAnonymize(e.target.checked)}
            />
            <span>Anonymiser les noms (partager uniquement ma boussole 6 axes)</span>
          </label>

          <div className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
            {anonymize ? (
              axes.map((axis) => {
                const val = report.userAxes[axis.id];
                const pole =
                  val === null
                    ? "Non évalué"
                    : val < 48
                      ? axis.leftPole
                      : val > 52
                        ? axis.rightPole
                        : "Position d'équilibre";
                return (
                  <div key={axis.id} style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", fontSize: "0.82rem" }}>
                    <span style={{ fontWeight: 700 }}>
                      {axis.emoji} {axis.shortLabel}
                    </span>
                    <span style={{ color: "var(--text-muted)", textAlign: "right" }}>{pole}</span>
                  </div>
                );
              })
            ) : (
              top3.map((entry) => (
                <div key={entry.candidate.id} style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", fontSize: "0.85rem", fontWeight: 700 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {entry.rank}. {entry.candidate.name}
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--brand)", flexShrink: 0 }}>
                      {entry.matchPct !== null ? `${entry.matchPct} %` : "N/C"}
                    </span>
                  </div>
                  <div
                    style={{
                      height: "8px",
                      borderRadius: "var(--radius-pill)",
                      backgroundColor: "var(--surface)",
                      border: "var(--border-width) solid var(--border)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${entry.matchPct ?? 0}%`,
                        backgroundColor: "var(--brand)",
                      }}
                    />
                  </div>
                </div>
              ))
            )}
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Calcul 100 % local dans votre navigateur (RGPD/CNIL) · {getShareSiteLabel()}
            </p>
          </div>

          {/* Permanently mounted live region so screen readers reliably announce status changes. */}
          <p
            role="status"
            aria-live="polite"
            style={{
              margin: 0,
              minHeight: "1.2rem",
              fontSize: "0.8rem",
              fontWeight: 600,
              color:
                feedback.tone === "error"
                  ? "var(--status-error)"
                  : "var(--status-success)",
            }}
          >
            {feedback.text}
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "0.5rem" }}>
            <button type="button" className="btn-ghost" onClick={handleDownloadSvg}>
              Export .svg
            </button>
            <button type="button" className="btn-secondary" onClick={handleCopy}>
              Copier le texte
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={isExporting}
              onClick={handleDownloadPng}
            >
              Télécharger l&apos;image (.png)
            </button>
            <button
              type="button"
              className="btn-solid"
              disabled={isExporting}
              onClick={handleShareImage}
            >
              {isExporting ? "Génération…" : "Partager mon image"}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
