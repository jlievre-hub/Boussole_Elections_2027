import { useMemo, useState, type CSSProperties } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import { ConsistencyBadge } from "../../components/ui/ConsistencyBadge";
import { BipolarGaugeList } from "../../components/ui/BipolarGaugeList";
import { ShareCardDialog } from "../../components/ui/ShareCardDialog";
import { SolidButton } from "../../components/ui/SolidButton";
import type { ThemeId } from "../../styles/themes";
import type { AxisId, Dilemma, ElectionDataset, ScoringReport, SourcedClaim } from "../../types/election";
import { EmptyResultsView } from "../states/StateViews";

interface ResultsScreenProps {
  dataset: ElectionDataset;
  report: ScoringReport;
  answers: Record<string, string | null>;
  selectedAxes: AxisId[];
  activeDilemmas: Dilemma[];
  themeId: ThemeId;
  onRetake: () => void;
  onExpandToAllAxes: () => void;
  onResetAll: () => void;
}

type ProofFilter = "selected" | "all" | "contradiction" | "unaddressed" | AxisId;

const SOURCE_TYPE_LABELS = {
  program: "Programme",
  vote: "Vote public",
  interview: "Déclaration",
  bill: "Proposition de loi",
} as const;

interface ClaimBoxProps {
  heading: string;
  accentVar: string;
  claim: SourcedClaim;
}

/**
 * Renders one side (Promise or Practice) of a candidate's sourced evidence block.
 */
function ClaimBox({ heading, accentVar, claim }: ClaimBoxProps) {
  return (
    <div
      style={{
        border: "var(--border-width) solid var(--border)",
        borderRadius: "var(--radius-sm)",
        padding: "0.85rem",
        backgroundColor: "var(--bg)",
        display: "flex",
        flexDirection: "column",
        gap: "0.45rem",
      }}
    >
      <span
        style={{
          fontSize: "0.75rem",
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: `var(${accentVar})`,
        }}
      >
        {heading} ({SOURCE_TYPE_LABELS[claim.sourceType]})
      </span>
      <p style={{ margin: 0, fontSize: "0.84rem", fontWeight: 600 }}>{claim.summary}</p>
      <blockquote className="quote-block" style={{ "--quote-accent": `var(${accentVar})` } as CSSProperties}>
        {claim.quote}
      </blockquote>
      <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-muted)" }}>
        Source : {claim.sourceTitle} ({claim.sourceDate})
      </p>
    </div>
  );
}

/**
 * Results and transparency hub: displays dilemma-by-dilemma candidate proximity,
 * diverging bipolar theme gauges, candidate rankings with explicit coverage, and
 * side-by-side Promise vs Practice proofs.
 */
export function ResultsScreen({
  dataset,
  report,
  answers,
  selectedAxes,
  activeDilemmas,
  themeId,
  onRetake,
  onExpandToAllAxes,
  onResetAll,
}: ResultsScreenProps) {
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>(
    report.rankings[0]?.candidate.id ?? dataset.candidates[0].id,
  );
  const [filter, setFilter] = useState<ProofFilter>("selected");
  const [shareOpen, setShareOpen] = useState(false);

  const selectedEntry = useMemo(
    () =>
      report.rankings.find((r) => r.candidate.id === selectedCandidateId) ??
      report.rankings[0],
    [report.rankings, selectedCandidateId],
  );

  const axisById = useMemo(
    () => new Map(dataset.axes.map((a) => [a.id, a])),
    [dataset.axes],
  );

  const visibleAxes = useMemo(() => {
    const filtered = dataset.axes.filter((ax) => selectedAxes.includes(ax.id));
    return filtered.length > 0 ? filtered : dataset.axes;
  }, [dataset.axes, selectedAxes]);

  if (report.answeredCount === 0) {
    return <EmptyResultsView onStartQuiz={onRetake} />;
  }

  const topEntry = report.rankings[0];
  const candidate = selectedEntry.candidate;
  const isPartialScope = selectedAxes.length < dataset.axes.length || activeDilemmas.length < dataset.dilemmas.length;

  const baseList = filter === "selected" ? activeDilemmas : dataset.dilemmas;
  const filteredDilemmas = baseList.filter((d) => {
    const pos = candidate.positions[d.id];
    if (filter === "contradiction") return pos?.consistency === "contradiction";
    if (filter === "unaddressed") return pos?.consistency === "unaddressed";
    if (filter !== "selected" && filter !== "all") return d.axisId === filter;
    return true;
  });

  const scopedTotal = activeDilemmas.length;
  function formatCoverage(entry: typeof topEntry): string {
    if (entry.unaddressedCount > 0) {
      return `${entry.totalPositioned}/${scopedTotal} traités · ${entry.unaddressedCount} non positionné${entry.unaddressedCount > 1 ? "s" : ""}`;
    }
    return `${entry.totalPositioned}/${scopedTotal} situations traitées`;
  }

  const selectedAxisLabels = dataset.axes
    .filter((a) => selectedAxes.includes(a.id))
    .map((a) => a.shortLabel)
    .join(", ");

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Hero Factual Results + Bipolar Theme Gauges Card */}
      <div className="card">
        <AxisRibbon axes={dataset.axes} />

        <div
          style={{
            padding: "1.1rem 1.4rem",
            borderBottom: "var(--border-width) solid var(--border)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <span className="pill pill-solid">
              Vos résultats · {report.answeredCount}/{report.totalDilemmas} situations
            </span>
            <h1 style={{ margin: 0, fontSize: "1.55rem", fontWeight: 800 }}>
              {topEntry.candidate.name}
            </h1>
          </div>
          <span
            className="pill axis-badge"
            style={
              {
                "--badge-color": "var(--brand)",
                fontSize: "1.1rem",
                fontFamily: "var(--font-mono)",
                padding: "0.45rem 0.9rem",
              } as CSSProperties
            }
          >
            {topEntry.matchPct} %
          </span>
        </div>

        <div
          className="card-padded"
          style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}
        >
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
            Proximité #1 · {formatCoverage(topEntry)} · {topEntry.comparedCount} comparaisons —
            calculé localement situation par situation ({topEntry.candidate.statusLabel}).
            {isPartialScope ? ` Thèmes retenus : ${selectedAxisLabels}.` : ""}
          </p>

          <BipolarGaugeList
            axes={visibleAxes}
            userAxes={report.userAxes}
            candidateAxes={candidate.axes}
            candidateName={candidate.name}
          />

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.6rem" }}>
            <SolidButton onClick={() => setShareOpen(true)}>
              Exporter ma carte résumé
            </SolidButton>
            {selectedAxes.length < dataset.axes.length && (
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

      {/* Candidate Selector Tabs */}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            fontSize: "0.8rem",
            color: "var(--text-muted)",
          }}
        >
          <span>Comparer les preuves d'un bloc pilote :</span>
          <span>
            {report.answeredCount}/{report.totalDilemmas} situations répondues
          </span>
        </div>

        <div className="tab-strip" role="tablist" aria-label="Candidats pilotes">
          {report.rankings.map((entry, idx) => {
            const active = entry.candidate.id === candidate.id;
            return (
              <button
                key={entry.candidate.id}
                type="button"
                role="tab"
                aria-selected={active}
                className="cand-tab"
                onClick={() => setSelectedCandidateId(entry.candidate.id)}
              >
                #{idx + 1} {entry.candidate.shortName} · {entry.matchPct} %
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Candidate Summary & Consistency Counts */}
      <div className="card card-padded" style={{ padding: "1.1rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem" }}>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              {candidate.statusLabel}
            </div>
            <h2 style={{ margin: "0.15rem 0", fontSize: "1.15rem", fontWeight: 800 }}>
              {candidate.name}
            </h2>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              {candidate.tagline}
            </p>
          </div>
          <span
            className="pill axis-badge"
            style={{ "--badge-color": "var(--brand-2)" } as CSSProperties}
          >
            {formatCoverage(selectedEntry)}
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
          <span className="pill status-aligned">✓ {selectedEntry.alignedCount} cohérents</span>
          <span className="pill status-nuanced">~ {selectedEntry.nuancedCount} nuancés</span>
          <span className="pill status-contradiction">
            ! {selectedEntry.contradictionCount} contradiction{selectedEntry.contradictionCount > 1 ? "s" : ""}
          </span>
          <span className="pill status-unaddressed">
            — {selectedEntry.unaddressedCount} non positionné{selectedEntry.unaddressedCount > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* Proof Filters */}
      <div className="tab-strip" role="group" aria-label="Filtrer les preuves">
        <button
          type="button"
          className={filter === "selected" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("selected")}
        >
          {isPartialScope ? `Ma sélection (${activeDilemmas.length})` : `Toutes (${dataset.dilemmas.length})`}
        </button>
        {isPartialScope && (
          <button
            type="button"
            className={filter === "all" ? "pill pill-solid" : "btn-secondary"}
            style={{ cursor: "pointer" }}
            onClick={() => setFilter("all")}
          >
            Toutes ({dataset.dilemmas.length})
          </button>
        )}
        <button
          type="button"
          className={filter === "contradiction" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("contradiction")}
        >
          Contradictions ({selectedEntry.contradictionCount})
        </button>
        <button
          type="button"
          className={filter === "unaddressed" ? "pill pill-solid" : "btn-secondary"}
          style={{ cursor: "pointer" }}
          onClick={() => setFilter("unaddressed")}
        >
          Non positionnés ({selectedEntry.unaddressedCount})
        </button>
        {dataset.axes.map((ax) => (
          <button
            key={ax.id}
            type="button"
            className={filter === ax.id ? "pill pill-solid" : "btn-secondary"}
            style={{ cursor: "pointer" }}
            onClick={() => setFilter(ax.id)}
          >
            {ax.emoji} {ax.shortLabel}
          </button>
        ))}
      </div>

      {/* Factual Promise vs Practice Proofs */}
      {filteredDilemmas.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
            Aucune situation ne correspond à ce filtre pour {candidate.shortName}.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {filteredDilemmas.map((dilemma, idx) => {
            const axis = axisById.get(dilemma.axisId) ?? dataset.axes[0];
            const pos = candidate.positions[dilemma.id];
            const userOptionId = answers[dilemma.id] ?? null;
            const userOpt = userOptionId
              ? dilemma.options.find((o) => o.id === userOptionId)
              : null;
            const candOpt = pos?.primaryOptionId
              ? dilemma.options.find((o) => o.id === pos.primaryOptionId)
              : null;

            return (
              <article
                key={dilemma.id}
                className="card card-padded"
                style={{ display: "flex", flexDirection: "column", gap: "0.95rem" }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: "0.6rem",
                    paddingBottom: "0.75rem",
                    borderBottom: "var(--border-width) solid var(--border)",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                    <AxisBadge axis={axis} label={`${dilemma.themeLabel} · #${idx + 1}`} />
                    <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 800 }}>
                      {dilemma.title}
                    </h3>
                  </div>
                  <ConsistencyBadge status={pos.consistency} />
                </div>

                <div className="card-subtle" style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  <div>
                    <strong>Votre choix : </strong>
                    <span style={{ color: "var(--text-muted)" }}>
                      {userOpt ? userOpt.label : "Non renseigné (passé)"}
                    </span>
                  </div>
                  <div>
                    <strong>Position {candidate.shortName} : </strong>
                    <span style={{ color: "var(--text-muted)" }}>
                      {candOpt ? candOpt.label : "Sujet non tranché dans le pré-programme pilote"}
                    </span>
                  </div>
                </div>

                <div className="grid-2">
                  <ClaimBox heading="Promesse" accentVar="--brand" claim={pos.promise} />
                  <ClaimBox heading="Pratique" accentVar="--brand-2" claim={pos.practice} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ShareCardDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        report={report}
        axes={dataset.axes}
        themeId={themeId}
      />
    </section>
  );
}
