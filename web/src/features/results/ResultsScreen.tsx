/**
 * Results and transparency hub designed to scale cleanly to 14+ candidates.
 *
 * Features:
 * - Vertical scannable ranking (Top 5 + expand all, `Ex æquo` badges, explicit
 *   coverage ratios, separate "Couverture insuffisante" section, Detail & Compare links)
 * - 6-axis bipolar comparison card handling `null` coordinates gracefully
 * - Lazy loading of per-candidate `positions.json` proof chunks
 * - Scoped proof filter counts (`gap_detected`, unpositioned, per-axis)
 * - Collapsible accordions with multi-source promises/practices, clickable links,
 *   and `⚑ Signaler une erreur` reporting links (never leaking user answers)
 */

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import { BipolarGaugeList } from "../../components/ui/BipolarGaugeList";
import { ClaimListBox } from "../../components/ui/ClaimBox";
import { ConsistencyBadge, StanceBadge } from "../../components/ui/ConsistencyBadge";
import { ShareCardDialog } from "../../components/ui/ShareCardDialog";
import { SolidButton } from "../../components/ui/SolidButton";
import { buildIssueReportUrl } from "../../config/site";
import { loadCandidatePositions } from "../../data/loadDataset";
import type { ThemeId } from "../../styles/themes";
import type {
  AxisId,
  CandidateMatchResult,
  CandidatePosition,
  CoreDataset,
  Dilemma,
  DilemmaWeight,
  ScoringReport,
} from "../../types/election";
import { EmptyResultsView, LoadingView } from "../states/StateViews";

interface ResultsScreenProps {
  core: CoreDataset;
  report: ScoringReport;
  answers: Record<string, string | null>;
  weights: Record<string, DilemmaWeight>;
  selectedAxes: AxisId[];
  activeDilemmas: Dilemma[];
  themeId: ThemeId;
  onRetake: () => void;
  onExpandToAllAxes: () => void;
  onResetAll: () => void;
  onNavigate: (path: string) => void;
}

type ProofFilter = "selected" | "all" | "gap_detected" | "unpositioned" | AxisId;

/**
 * Results screen combining vertical candidate ranking, bipolar gauges, and
 * expandable Promise vs Practice evidence accordions.
 */
export function ResultsScreen({
  core,
  report,
  answers,
  weights,
  selectedAxes,
  activeDilemmas,
  themeId,
  onRetake,
  onExpandToAllAxes,
  onResetAll,
  onNavigate,
}: ResultsScreenProps) {
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>(
    report.rankings[0]?.candidate.id ?? core.candidates[0]?.id ?? "",
  );
  const [showAllRanked, setShowAllRanked] = useState(false);
  const [filter, setFilter] = useState<ProofFilter>("selected");
  const [shareOpen, setShareOpen] = useState(false);
  const [positionsByCandidate, setPositionsByCandidate] = useState<
    Record<string, Record<string, CandidatePosition>>
  >({});
  const [loadingPositions, setLoadingPositions] = useState(false);
  const [positionsError, setPositionsError] = useState<string | null>(null);

  const selectedEntry = useMemo(
    () =>
      report.rankings.find((r) => r.candidate.id === selectedCandidateId) ??
      report.rankings[0],
    [report.rankings, selectedCandidateId],
  );

  const axisById = useMemo(
    () => new Map(core.axes.map((a) => [a.id, a])),
    [core.axes],
  );

  const partyById = useMemo(
    () => new Map(core.parties.map((p) => [p.id, p])),
    [core.parties],
  );

  const visibleAxes = useMemo(() => {
    const filtered = core.axes.filter((ax) => selectedAxes.includes(ax.id));
    return filtered.length > 0 ? filtered : core.axes;
  }, [core.axes, selectedAxes]);

  // Lazily load sourced positions for the currently inspected candidate.
  useEffect(() => {
    const candId = selectedEntry?.candidate.id;
    if (!candId || positionsByCandidate[candId]) {
      setPositionsError(null);
      return;
    }

    let cancelled = false;
    setLoadingPositions(true);
    setPositionsError(null);

    loadCandidatePositions(candId, core).then((res) => {
      if (cancelled) return;
      setLoadingPositions(false);
      if (res.ok) {
        setPositionsByCandidate((prev) => ({ ...prev, [candId]: res.data.positions }));
      } else {
        setPositionsError(res.error);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedEntry?.candidate.id, core, positionsByCandidate]);

  if (report.answeredCount === 0 || !selectedEntry) {
    return (
      <EmptyResultsView
        onStartQuiz={onRetake}
        onExploreCandidates={() => onNavigate("/candidats")}
      />
    );
  }

  const candidate = selectedEntry.candidate;
  const candidatePositions = positionsByCandidate[candidate.id] ?? null;
  const isPartialScope =
    selectedAxes.length < core.axes.length ||
    activeDilemmas.length < core.dilemmas.length;

  const sufficientRankings = report.rankings.filter((r) => !r.insufficientCoverage);
  const insufficientRankings = report.rankings.filter((r) => r.insufficientCoverage);
  const visibleSufficient = showAllRanked
    ? sufficientRankings
    : sufficientRankings.slice(0, 5);

  const topSufficient = sufficientRankings[0] ?? report.rankings[0];
  const compareTargetSlug =
    topSufficient.candidate.slug !== candidate.slug
      ? topSufficient.candidate.slug
      : (report.rankings.find((r) => r.candidate.slug !== candidate.slug)?.candidate.slug ??
        candidate.slug);

  // Scope filter counts strictly to `activeDilemmas` for gap_detected and unpositioned.
  const breakdownByDilemma = new Map(
    selectedEntry.dilemmaBreakdown.map((b) => [b.dilemmaId, b]),
  );

  const baseList = filter === "all" ? core.dilemmas : activeDilemmas;
  const filteredDilemmas = baseList.filter((d) => {
    const b = breakdownByDilemma.get(d.id);
    const pos = candidatePositions?.[d.id];
    const consistency = pos?.consistency ?? b?.consistency;
    const stance = pos?.stanceStatus ?? b?.stanceStatus;
    if (filter === "gap_detected") return consistency === "gap_detected";
    if (filter === "unpositioned") {
      return stance !== "positioned" && stance !== "compromise";
    }
    if (filter !== "selected" && filter !== "all") return d.axisId === filter;
    return true;
  });

  const scopedTotal = activeDilemmas.length;
  function formatCoverage(entry: CandidateMatchResult): string {
    return `${entry.totalPositioned}/${scopedTotal} situations traitées · ${entry.comparedCount} comparées`;
  }

  function renderRankingRow(entry: CandidateMatchResult) {
    const isSelected = entry.candidate.id === candidate.id;
    const party = partyById.get(entry.candidate.partyId);
    const pctText = entry.matchPct !== null ? `${entry.matchPct} %` : "N/C";
    const rowCompareSlug =
      entry.candidate.slug !== topSufficient.candidate.slug
        ? topSufficient.candidate.slug
        : (report.rankings.find((r) => r.candidate.slug !== entry.candidate.slug)?.candidate.slug ??
          entry.candidate.slug);

    return (
      <div
        key={entry.candidate.id}
        className={`ranking-row ${isSelected ? "is-selected" : ""}`}
      >
        <div className="ranking-row-main">
          <div className="ranking-row-title-line">
            {entry.insufficientCoverage ? (
              <span className="pill status-no-record" style={{ fontSize: "0.7rem" }}>
                <span aria-hidden="true">—</span> Hors classement
              </span>
            ) : (
              <span className="ranking-rank">
                <span aria-hidden="true">#{entry.rank}</span>
                <span className="sr-only">Rang {entry.rank}</span>
              </span>
            )}
            {!entry.insufficientCoverage && entry.isTied && (
              <span className="pill status-nuanced" style={{ fontSize: "0.7rem" }}>
                Ex æquo
              </span>
            )}
            <strong style={{ fontSize: "0.95rem" }}>{entry.candidate.name}</strong>
            {party && (
              <span className="pill status-no-record" style={{ fontSize: "0.7rem" }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "999px",
                    backgroundColor: party.colorHex,
                    display: "inline-block",
                  }}
                />
                {party.acronym}
              </span>
            )}
          </div>

          <div className="ranking-bar-row">
            <div className="ranking-bar-track" aria-hidden="true">
              <div
                className="ranking-bar-fill"
                style={{
                  width: `${entry.matchPct ?? 0}%`,
                  backgroundColor: isSelected ? "var(--brand)" : "var(--brand-2)",
                }}
              />
            </div>
            <span className="ranking-pct">{pctText}</span>
          </div>

          <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
            {entry.candidate.statusLabel} · Couverture : {entry.comparedCount}/{report.answeredCount}{" "}
            comparées ({entry.totalPositioned}/{scopedTotal} positionnées)
          </div>
        </div>

        <div className="ranking-row-actions">
          <button
            type="button"
            className={isSelected ? "pill pill-solid" : "btn-secondary"}
            style={{ cursor: "pointer" }}
            aria-pressed={isSelected}
            onClick={() => setSelectedCandidateId(entry.candidate.id)}
          >
            {isSelected ? "Affiché ✓" : "Voir preuves"}
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onNavigate(`/candidats/${entry.candidate.slug}`)}
          >
            Détail
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onNavigate(`/comparer/${entry.candidate.slug}/${rowCompareSlug}`)}
          >
            Comparer
          </button>
        </div>
      </div>
    );
  }

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Vertical Scannable Ranking Card */}
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <span className="pill pill-solid" style={{ width: "fit-content" }}>
                Vos résultats · {report.answeredCount}/{report.totalDilemmas} situations
              </span>
              <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 800 }}>
                Classement de proximité factuelle
              </h1>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>
                Calculé 100 % dans votre navigateur, sans bonus central ni biais alphabétique.
                {Object.keys(weights).length > 0
                  ? ` ${Object.keys(weights).length} sujet${Object.keys(weights).length > 1 ? "s" : ""} pondéré${Object.keys(weights).length > 1 ? "s" : ""} ×2.`
                  : ""}
              </p>
            </div>

            <SolidButton onClick={() => setShareOpen(true)}>
              Partager / Exporter ma carte
            </SolidButton>
          </div>

          {sufficientRankings.length > 0 ? (
            <div className="ranking-list">
              {visibleSufficient.map(renderRankingRow)}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-muted)" }}>
              Aucun profil n&apos;atteint 50 % de situations comparables sur votre sélection actuelle.
            </p>
          )}

          {sufficientRankings.length > 5 && (
            <div style={{ display: "flex", justifyContent: "center" }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowAllRanked((v) => !v)}
              >
                {showAllRanked
                  ? "Réduire au Top 5"
                  : `Afficher tous les candidats (${sufficientRankings.length})`}
              </button>
            </div>
          )}

          {insufficientRankings.length > 0 && (
            <div
              style={{
                marginTop: "0.5rem",
                paddingTop: "1rem",
                borderTop: "var(--border-width) solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: "0.7rem",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 800 }}>
                  Couverture insuffisante (&lt; 50 % de situations comparables)
                </h2>
                <p style={{ margin: "0.2rem 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                  Ces profils n&apos;ont pas encore assez de positions sourcées sur vos réponses pour
                  figurer dans le classement principal.
                </p>
              </div>
              <div className="ranking-list">
                {insufficientRankings.map(renderRankingRow)}
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.55rem", paddingTop: "0.25rem" }}>
            {selectedAxes.length < core.axes.length && (
              <button type="button" className="btn-secondary" onClick={onExpandToAllAxes}>
                Compléter avec les autres thèmes
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={onRetake}>
              Modifier mes réponses
            </button>
            <button type="button" className="btn-ghost" onClick={onResetAll}>
              Recommencer à zéro
            </button>
          </div>
        </div>
      </div>

      {/* 6-Axis Bipolar Comparison Card */}
      <div className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <BipolarGaugeList
          axes={visibleAxes}
          userAxes={report.userAxes}
          candidateAxes={candidate.axes}
          candidateName={candidate.name}
          primaryLabel="Vous"
          secondaryLabel={candidate.shortName}
        />
      </div>

      {/* Selected Candidate Summary & Consistency Counts */}
      <div
        className="card card-padded"
        style={{ padding: "1.1rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.8rem" }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "0.75rem",
          }}
        >
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              {candidate.statusLabel} · Vérifié le {candidate.lastVerifiedAt}
            </div>
            <h2 style={{ margin: "0.15rem 0", fontSize: "1.15rem", fontWeight: 800 }}>
              Preuves sourcées : {candidate.name}
            </h2>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              {candidate.tagline}
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate(`/candidats/${candidate.slug}`)}
            >
              Fiche complète →
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate(`/comparer/${candidate.slug}/${compareTargetSlug}`)}
            >
              Face-à-face
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
          <span
            className="pill axis-badge"
            style={{ "--badge-color": "var(--brand)" } as CSSProperties}
          >
            {formatCoverage(selectedEntry)}
          </span>
          <span className="pill status-aligned">✓ {selectedEntry.alignedCount} cohérents</span>
          <span className="pill status-nuanced">~ {selectedEntry.nuancedCount} nuancés</span>
          <span className="pill status-gap">
            ! {selectedEntry.gapDetectedCount} écart{selectedEntry.gapDetectedCount > 1 ? "s" : ""} relevé{selectedEntry.gapDetectedCount > 1 ? "s" : ""}
          </span>
          <span className="pill status-no-record">
            — {selectedEntry.noRecordCount} sans bilan parlementaire
          </span>
        </div>
      </div>

      {/* Proof Filters (counts scoped strictly to activeDilemmas) */}
      <div className="tab-strip" role="group" aria-label="Filtrer les preuves">
        <button
          type="button"
          aria-pressed={filter === "selected"}
          className={filter === "selected" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("selected")}
        >
          {isPartialScope
            ? `Ma sélection (${activeDilemmas.length})`
            : `Toutes (${activeDilemmas.length})`}
        </button>
        {isPartialScope && (
          <button
            type="button"
            aria-pressed={filter === "all"}
            className={filter === "all" ? "pill pill-solid" : "btn-secondary"}
            style={{ cursor: "pointer" }}
            onClick={() => setFilter("all")}
          >
            Toutes ({core.dilemmas.length})
          </button>
        )}
        <button
          type="button"
          aria-pressed={filter === "gap_detected"}
          className={filter === "gap_detected" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("gap_detected")}
        >
          Écarts relevés ({selectedEntry.gapDetectedCount})
        </button>
        <button
          type="button"
          aria-pressed={filter === "unpositioned"}
          className={filter === "unpositioned" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("unpositioned")}
        >
          Non positionnés ({selectedEntry.unaddressedCount})
        </button>
        {(isPartialScope ? visibleAxes : core.axes).map((ax) => (
          <button
            key={ax.id}
            type="button"
            aria-pressed={filter === ax.id}
            className={filter === ax.id ? "pill pill-solid" : "btn-secondary"}
            style={{ cursor: "pointer" }}
            onClick={() => setFilter(ax.id)}
          >
            {ax.emoji} {ax.shortLabel}
          </button>
        ))}
      </div>

      {/* Collapsible Dilemma Proof Accordions */}
      {loadingPositions ? (
        <LoadingView label={`Chargement des preuves sourcées de ${candidate.shortName}…`} />
      ) : positionsError ? (
        <div role="alert" className="card card-padded" style={{ borderColor: "var(--status-error)" }}>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--status-error)" }}>
            {positionsError}
          </p>
        </div>
      ) : filteredDilemmas.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
            Aucune situation ne correspond à ce filtre pour {candidate.shortName}.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {filteredDilemmas.map((dilemma, idx) => {
            const axis = axisById.get(dilemma.axisId) ?? core.axes[0];
            const pos = candidatePositions?.[dilemma.id];
            const userOptionId = answers[dilemma.id] ?? null;
            const userOpt = userOptionId
              ? dilemma.options.find((o) => o.id === userOptionId)
              : null;
            const candOpt = pos?.primaryOptionId
              ? dilemma.options.find((o) => o.id === pos.primaryOptionId)
              : null;
            const isWeighted = weights[dilemma.id] === 2;
            const reportUrl = buildIssueReportUrl({
              candidateId: candidate.id,
              dilemmaId: dilemma.id,
              datasetVersion: core.version,
            });

            return (
              <details key={dilemma.id} className="card proof-accordion" open={idx < 2}>
                <summary className="proof-accordion-summary">
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
                      <AxisBadge axis={axis} label={`${dilemma.themeLabel} · #${idx + 1}`} />
                      {isWeighted && (
                        <span className="pill pill-solid" style={{ fontSize: "0.7rem" }}>
                          ★ ×2
                        </span>
                      )}
                      {pos && <ConsistencyBadge status={pos.consistency} />}
                      {pos && pos.stanceStatus !== "positioned" && (
                        <StanceBadge status={pos.stanceStatus} />
                      )}
                    </div>
                    <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>
                      {dilemma.title}
                    </h3>
                  </div>
                  <span className="proof-accordion-chevron" aria-hidden="true">
                    ▾
                  </span>
                </summary>

                <div className="proof-accordion-body">
                  <div
                    className="card-subtle"
                    style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}
                  >
                    <div>
                      <strong>Votre choix : </strong>
                      <span style={{ color: "var(--text-muted)" }}>
                        {userOpt ? userOpt.label : "Non renseigné (passé)"}
                      </span>
                    </div>
                    <div>
                      <strong>Position {candidate.shortName} : </strong>
                      <span style={{ color: "var(--text-muted)" }}>
                        {candOpt
                          ? candOpt.label
                          : (pos?.absenceNote ?? "Position non encore arrêtée.")}
                      </span>
                    </div>
                  </div>

                  {pos && (
                    <div className="grid-2">
                      <ClaimListBox
                        heading="Promesses & programme"
                        accentVar="--brand"
                        claims={pos.promises}
                        emptyMessage={
                          pos.absenceNote ?? "Aucune promesse sourcée enregistrée sur ce sujet."
                        }
                      />
                      <ClaimListBox
                        heading="Pratique & scrutins (2022–2027)"
                        accentVar="--brand-2"
                        claims={pos.practices}
                        emptyMessage="Aucun scrutin ou acte parlementaire recensé sur la période."
                      />
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                      fontSize: "0.75rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    <span>
                      Vérifié le {pos?.lastVerifiedAt ?? candidate.lastVerifiedAt}
                    </span>
                    <a
                      href={reportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="app-footer-link"
                    >
                      ⚑ Signaler une erreur<span className="sr-only"> (nouvel onglet)</span>
                    </a>
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}

      <ShareCardDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        report={report}
        axes={core.axes}
        themeId={themeId}
        datasetVersion={core.version}
      />
    </section>
  );
}
