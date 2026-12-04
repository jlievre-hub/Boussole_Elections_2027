import { useEffect, useRef, useState } from "react";
import { buildShareCardSvg, buildSummaryText } from "../../engine/exportCard";
import { getThemeDefinition, type ThemeId } from "../../styles/themes";
import type { Axis, ScoringReport } from "../../types/election";
import { AxisRibbon } from "./AxisRibbon";

interface ShareCardDialogProps {
  open: boolean;
  onClose: () => void;
  report: ScoringReport;
  axes: Axis[];
  themeId: ThemeId;
}

/**
 * Client-side summary card preview & local export modal (copy text or download
 * standalone SVG file without any server interaction).
 */
export function ShareCardDialog({
  open,
  onClose,
  report,
  axes,
  themeId,
}: ShareCardDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [feedback, setFeedback] = useState<string>("");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setFeedback("");
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const top3 = report.rankings.slice(0, 3);

  function handleCopy() {
    const text = buildSummaryText(report);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => setFeedback("Résumé copié dans le presse-papiers !"))
        .catch(() => setFeedback("Impossible d'accéder au presse-papiers."));
    } else {
      setFeedback("Copie automatique indisponible sur ce navigateur.");
    }
  }

  function handleDownloadSvg() {
    const theme = getThemeDefinition(themeId);
    const styles = getComputedStyle(document.documentElement);
    const svgContent = buildShareCardSvg(report, axes, {
      bg: styles.getPropertyValue("--bg").trim() || "#f6f7fb",
      surface: styles.getPropertyValue("--surface").trim() || "#ffffff",
      border: styles.getPropertyValue("--border").trim() || "#d5d9e5",
      text: styles.getPropertyValue("--text").trim() || "#111827",
      textMuted: styles.getPropertyValue("--text-muted").trim() || "#4b5563",
      textOnSolid: styles.getPropertyValue("--text-on-solid").trim() || "#ffffff",
      brand: styles.getPropertyValue("--brand").trim() || theme.brandHex,
      axisColors: theme.axisHexes,
    });

    const blob = new Blob([svgContent], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "boussole-2027-resultats.svg";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback("Carte SVG téléchargée localement !");
  }

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="share-dialog-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card" style={{ border: "none" }}>
        <AxisRibbon axes={axes} />
        <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.75rem" }}>
            <div>
              <span className="pill pill-solid">
                Boussole 2027 · Carte résumé
              </span>
              <h2 id="share-dialog-title" style={{ margin: "0.5rem 0 0.15rem", fontSize: "1.2rem", fontWeight: 800 }}>
                Mes résultats comparatifs
              </h2>
              <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Basé sur {report.answeredCount}/{report.totalDilemmas} situations
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Fermer
            </button>
          </div>

          <div className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {top3.map((entry, idx) => (
              <div key={entry.candidate.id} style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 700 }}>
                  <span>
                    {idx + 1}. {entry.candidate.name}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--brand)" }}>
                    {entry.matchPct} %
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
                      width: `${entry.matchPct}%`,
                      backgroundColor: "var(--brand)",
                    }}
                  />
                </div>
              </div>
            ))}
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Basé sur {report.answeredCount}/{report.totalDilemmas} situations · Calcul 100 % local (RGPD/CNIL).
            </p>
          </div>

          {feedback && (
            <p
              role="status"
              style={{ margin: 0, fontSize: "0.8rem", fontWeight: 600, color: "var(--status-success)" }}
            >
              {feedback}
            </p>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "0.5rem" }}>
            <button type="button" className="btn-secondary" onClick={handleCopy}>
              Copier le texte
            </button>
            <button type="button" className="btn-solid" onClick={handleDownloadSvg}>
              Télécharger ma carte (.svg)
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
