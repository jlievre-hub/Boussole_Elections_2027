/**
 * Full candidate profile screen (`/candidats/:slug`).
 *
 * Lazily loads `positions.json` and `program.json` static chunks for the
 * requested candidate and presents candidacy status, endorsements, external
 * institutional identifiers, 6-axis qualitative profile, collapsible positions
 * accordion, structured program measures, timeline revisions, and right of reply.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import { BipolarGaugeList } from "../../components/ui/BipolarGaugeList";
import { ClaimListBox } from "../../components/ui/ClaimBox";
import { ConsistencyBadge, StanceBadge } from "../../components/ui/ConsistencyBadge";
import { buildIssueReportUrl, buildRightOfReplyUrl } from "../../config/site";
import { loadCandidatePositions, loadCandidateProgram } from "../../data/loadDataset";
import type {
  AxisId,
  CandidatePosition,
  CoreDataset,
  ProgramMeasure,
} from "../../types/election";
import { LoadingView } from "../states/StateViews";

interface CandidateDetailScreenProps {
  core: CoreDataset;
  slug: string;
  userAxes?: Record<AxisId, number | null>;
  hasUserAnswers: boolean;
  onNavigate: (path: string) => void;
}

type DetailTab = "positions" | "program" | "timeline" | "reply";

const SHIFT_TYPE_LABELS = {
  initial: "Position initiale",
  clarification: "Précision",
  nuance: "Nuance",
  reversal: "Changement de position",
} as const;

const MEASURE_STATUS_LABELS = {
  active: "Active",
  updated: "Actualisée",
  dropped: "Abandonnée",
} as const;

/**
 * Renders the full sourced dossier for one candidate or pilot bloc.
 */
export function CandidateDetailScreen({
  core,
  slug,
  userAxes,
  hasUserAnswers,
  onNavigate,
}: CandidateDetailScreenProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>("positions");
  const [axisFilter, setAxisFilter] = useState<AxisId | "all">("all");
  const [positions, setPositions] = useState<Record<string, CandidatePosition> | null>(null);
  const [measures, setMeasures] = useState<ProgramMeasure[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const tabRefs = useRef<Record<DetailTab, HTMLButtonElement | null>>({
    positions: null,
    program: null,
    timeline: null,
    reply: null,
  });

  const DETAIL_TABS: readonly DetailTab[] = ["positions", "program", "timeline", "reply"];

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, current: DetailTab) {
    const idx = DETAIL_TABS.indexOf(current);
    let next: DetailTab | null = null;
    if (event.key === "ArrowRight") next = DETAIL_TABS[(idx + 1) % DETAIL_TABS.length];
    else if (event.key === "ArrowLeft") {
      next = DETAIL_TABS[(idx - 1 + DETAIL_TABS.length) % DETAIL_TABS.length];
    } else if (event.key === "Home") next = DETAIL_TABS[0];
    else if (event.key === "End") next = DETAIL_TABS[DETAIL_TABS.length - 1];

    if (next) {
      event.preventDefault();
      setActiveTab(next);
      tabRefs.current[next]?.focus();
    }
  }

  const candidate = useMemo(
    () => core.candidates.find((c) => c.slug === slug || c.id === slug) ?? null,
    [core.candidates, slug],
  );

  const party = useMemo(
    () => (candidate ? core.parties.find((p) => p.id === candidate.partyId) ?? null : null),
    [core.parties, candidate],
  );

  const axisById = useMemo(
    () => new Map(core.axes.map((a) => [a.id, a])),
    [core.axes],
  );

  useEffect(() => {
    if (!candidate) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      loadCandidatePositions(candidate.id, core),
      loadCandidateProgram(candidate.id, core),
    ]).then(([posRes, progRes]) => {
      if (cancelled) return;
      setLoading(false);
      if (posRes.ok) {
        setPositions(posRes.data.positions);
      } else {
        setLoadError(posRes.error);
      }
      if (progRes.ok) {
        setMeasures(progRes.data.measures);
      } else {
        setMeasures([]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [candidate, core]);

  // Aggregate all dated timeline entries across dilemmas for chronological browsing.
  // Declared before any conditional return to satisfy React's Rules of Hooks.
  const allTimelineEvents = useMemo(() => {
    if (!positions) return [];
    const list: Array<{
      dilemmaId: string;
      dilemmaTitle: string;
      date: string;
      summary: string;
      sourceTitle: string;
      sourceUrl?: string;
      shiftType: "initial" | "clarification" | "nuance" | "reversal";
    }> = [];
    for (const dilemma of core.dilemmas) {
      const pos = positions[dilemma.id];
      if (!pos?.timeline) continue;
      for (const rev of pos.timeline) {
        list.push({
          dilemmaId: dilemma.id,
          dilemmaTitle: dilemma.title,
          ...rev,
        });
      }
    }
    return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [positions, core.dilemmas]);

  if (!candidate) {
    return (
      <section className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800 }}>
          Candidat introuvable
        </h1>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
          Aucun profil ne correspond à l&apos;identifiant « {slug} » dans le corpus actuel.
        </p>
        <div>
          <button type="button" className="btn-solid" onClick={() => onNavigate("/candidats")}>
            Retour à l&apos;annuaire des candidats
          </button>
        </div>
      </section>
    );
  }

  const comparePartner =
    core.candidates.find((c) => c.slug !== candidate.slug)?.slug ?? candidate.slug;

  const filteredDilemmas = core.dilemmas.filter(
    (d) => axisFilter === "all" || d.axisId === axisFilter,
  );

  const replies = candidate.rightOfReply ?? [];

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
        <button type="button" className="btn-ghost" onClick={() => onNavigate("/candidats")}>
          ← Tous les candidats
        </button>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate(`/comparer/${candidate.slug}/${comparePartner}`)}
          >
            Comparer en face-à-face
          </button>
          <a
            href={buildRightOfReplyUrl({ candidateId: candidate.id, datasetVersion: core.version })}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ textDecoration: "none" }}
          >
            Exercer un droit de réponse <span aria-hidden="true">↗</span>
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      </div>

      {/* Candidate identity card */}
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center" }}>
            {party && (
              <span className="pill status-no-record">
                <span
                  aria-hidden="true"
                  style={{
                    width: "9px",
                    height: "9px",
                    borderRadius: "999px",
                    backgroundColor: party.colorHex,
                    display: "inline-block",
                  }}
                />
                {party.name} ({party.acronym})
              </span>
            )}
            <span className="pill status-aligned">{candidate.statusLabel}</span>
            {typeof candidate.endorsementsCount === "number" && (
              <span className="pill status-nuanced">
                {candidate.endorsementsCount} parrainages
                {candidate.endorsementsUpdatedAt ? ` (${candidate.endorsementsUpdatedAt})` : ""}
              </span>
            )}
          </div>

          <div>
            <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 800 }}>
              {candidate.name}
            </h1>
            <p style={{ margin: "0.35rem 0 0", fontSize: "0.92rem", color: "var(--text-muted)" }}>
              {candidate.tagline}
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", fontSize: "0.8rem" }}>
            <span className="pill status-no-record">
              {candidate.coverageStats.positionedCount}/{candidate.coverageStats.totalDilemmas} situations positionnées
            </span>
            <span className="pill status-aligned">
              {candidate.coverageStats.withParliamentaryRecord} avec bilan parlementaire
            </span>
            <span className="pill status-gap">
              {candidate.coverageStats.gapDetectedCount} écart{candidate.coverageStats.gapDetectedCount > 1 ? "s" : ""} relevé{candidate.coverageStats.gapDetectedCount > 1 ? "s" : ""}
            </span>
            <span className="pill status-no-record">
              Vérifié le {candidate.lastVerifiedAt}
            </span>
          </div>

          {(candidate.officialProgramUrl || candidate.externalIds) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", fontSize: "0.8rem" }}>
              {candidate.officialProgramUrl && (
                <a
                  href={candidate.officialProgramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="app-footer-link"
                >
                  Programme officiel <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
              )}
              {party?.officialUrl && (
                <a
                  href={party.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="app-footer-link"
                >
                  Site du parti <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
              )}
              {candidate.externalIds?.assembleeId && (
                <span style={{ color: "var(--text-muted)" }}>
                  ID Assemblée : {candidate.externalIds.assembleeId}
                </span>
              )}
              {candidate.externalIds?.senatId && (
                <span style={{ color: "var(--text-muted)" }}>
                  ID Sénat : {candidate.externalIds.senatId}
                </span>
              )}
              {candidate.externalIds?.europarlId && (
                <span style={{ color: "var(--text-muted)" }}>
                  ID Parlement européen : {candidate.externalIds.europarlId}
                </span>
              )}
            </div>
          )}

          <BipolarGaugeList
            axes={core.axes}
            userAxes={hasUserAnswers ? userAxes : undefined}
            candidateAxes={candidate.axes}
            candidateName={candidate.name}
            primaryLabel="Vous"
            secondaryLabel={candidate.shortName}
          />
        </div>
      </div>

      {/* Complete ARIA tablist with roving tabIndex and keyboard navigation */}
      <div className="tab-strip" role="tablist" aria-label="Sections de la fiche candidat">
        <button
          ref={(el) => { tabRefs.current.positions = el; }}
          id="tab-positions"
          type="button"
          role="tab"
          aria-selected={activeTab === "positions"}
          aria-controls="tabpanel-detail"
          tabIndex={activeTab === "positions" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "positions")}
          onClick={() => setActiveTab("positions")}
        >
          Positions ({core.dilemmas.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.program = el; }}
          id="tab-program"
          type="button"
          role="tab"
          aria-selected={activeTab === "program"}
          aria-controls="tabpanel-detail"
          tabIndex={activeTab === "program" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "program")}
          onClick={() => setActiveTab("program")}
        >
          Mesures du programme ({measures.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.timeline = el; }}
          id="tab-timeline"
          type="button"
          role="tab"
          aria-selected={activeTab === "timeline"}
          aria-controls="tabpanel-detail"
          tabIndex={activeTab === "timeline" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "timeline")}
          onClick={() => setActiveTab("timeline")}
        >
          Évolutions ({allTimelineEvents.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.reply = el; }}
          id="tab-reply"
          type="button"
          role="tab"
          aria-selected={activeTab === "reply"}
          aria-controls="tabpanel-detail"
          tabIndex={activeTab === "reply" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "reply")}
          onClick={() => setActiveTab("reply")}
        >
          Droit de réponse ({replies.length})
        </button>
      </div>

      <div id="tabpanel-detail" role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
      {loading ? (
        <LoadingView label={`Chargement du dossier sourcé de ${candidate.shortName}…`} />
      ) : loadError ? (
        <div role="alert" className="card card-padded" style={{ borderColor: "var(--status-error)" }}>
          <p style={{ margin: 0, color: "var(--status-error)", fontSize: "0.86rem" }}>
            {loadError}
          </p>
        </div>
      ) : activeTab === "positions" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div className="tab-strip" role="group" aria-label="Filtrer par thème">
            <button
              type="button"
              aria-pressed={axisFilter === "all"}
              className={axisFilter === "all" ? "pill pill-solid" : "btn-secondary"}
              style={{ cursor: "pointer" }}
              onClick={() => setAxisFilter("all")}
            >
              Tous les thèmes ({core.dilemmas.length})
            </button>
            {core.axes.map((ax) => (
              <button
                key={ax.id}
                type="button"
                aria-pressed={axisFilter === ax.id}
                className={axisFilter === ax.id ? "pill pill-solid" : "btn-secondary"}
                style={{ cursor: "pointer" }}
                onClick={() => setAxisFilter(ax.id)}
              >
                {ax.emoji} {ax.shortLabel}
              </button>
            ))}
          </div>

          {filteredDilemmas.map((dilemma, idx) => {
            const axis = axisById.get(dilemma.axisId) ?? core.axes[0];
            const pos = positions?.[dilemma.id];
            const candOpt = pos?.primaryOptionId
              ? dilemma.options.find((o) => o.id === pos.primaryOptionId)
              : null;
            const reportUrl = buildIssueReportUrl({
              candidateId: candidate.id,
              dilemmaId: dilemma.id,
              datasetVersion: core.version,
            });

            return (
              <details key={dilemma.id} className="card proof-accordion" open={idx < 2}>
                <summary className="proof-accordion-summary">
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", flex: 1 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
                      <AxisBadge axis={axis} label={dilemma.themeLabel} />
                      {pos && <ConsistencyBadge status={pos.consistency} />}
                      {pos && pos.stanceStatus !== "positioned" && (
                        <StanceBadge status={pos.stanceStatus} />
                      )}
                    </div>
                    <h2 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>
                      {dilemma.title}
                    </h2>
                  </div>
                  <span className="proof-accordion-chevron" aria-hidden="true">▾</span>
                </summary>

                <div className="proof-accordion-body">
                  <div className="card-subtle" style={{ fontSize: "0.83rem" }}>
                    <strong>Position retenue : </strong>
                    <span style={{ color: "var(--text-muted)" }}>
                      {candOpt
                        ? candOpt.label
                        : (pos?.absenceNote ?? "Position non encore arrêtée.")}
                    </span>
                  </div>

                  {pos && (
                    <div className="grid-2">
                      <ClaimListBox
                        heading="Promesses & programme"
                        accentVar="--brand"
                        claims={pos.promises}
                        emptyMessage={pos.absenceNote ?? "Aucune promesse sourcée sur ce thème."}
                      />
                      <ClaimListBox
                        heading="Pratique & scrutins (2022–2027)"
                        accentVar="--brand-2"
                        claims={pos.practices}
                        emptyMessage="Aucun scrutin parlementaire recensé sur la période."
                      />
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                      fontSize: "0.75rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    <span>Vérifié le {pos?.lastVerifiedAt ?? candidate.lastVerifiedAt}</span>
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
      ) : activeTab === "program" ? (
        measures.length === 0 ? (
          <div className="card card-padded" style={{ textAlign: "center" }}>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
              Aucune mesure structurée publiée pour le moment dans le dossier programme de {candidate.name}.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
            {measures.map((measure) => {
              const axis = axisById.get(measure.axisId) ?? core.axes[0];
              return (
                <article key={measure.id} className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                    <AxisBadge axis={axis} label={measure.subTheme} />
                    <span className="pill status-aligned">{MEASURE_STATUS_LABELS[measure.status]}</span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 800 }}>
                    {measure.title}
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-muted)" }}>
                    {measure.summary}
                  </p>
                  {measure.costEstimate && (
                    <p style={{ margin: 0, fontSize: "0.8rem" }}>
                      <strong>Chiffrage annoncé :</strong> {measure.costEstimate}
                      {measure.costSource ? ` (${measure.costSource})` : ""}
                    </p>
                  )}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", fontSize: "0.76rem", color: "var(--text-muted)" }}>
                    <span>Source : {measure.sourceTitle}</span>
                    {measure.sourceUrl && (
                      <a href={measure.sourceUrl} target="_blank" rel="noopener noreferrer" className="app-footer-link">
                        Consulter <span aria-hidden="true">↗</span>
                        <span className="sr-only"> (nouvel onglet)</span>
                      </a>
                    )}
                    {measure.archiveUrl && (
                      <a href={measure.archiveUrl} target="_blank" rel="noopener noreferrer" className="app-footer-link">
                        Archive <span aria-hidden="true">↗</span>
                        <span className="sr-only"> (nouvel onglet)</span>
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : activeTab === "timeline" ? (
        allTimelineEvents.length === 0 ? (
          <div className="card card-padded" style={{ textAlign: "center" }}>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
              Aucune évolution datée enregistrée dans la chronologie de {candidate.name} pour le moment.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {allTimelineEvents.map((ev, idx) => (
              <article key={`${ev.dilemmaId}-${ev.date}-${idx}`} className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center" }}>
                  <span className="pill status-no-record">{ev.date}</span>
                  <span className="pill status-nuanced">{SHIFT_TYPE_LABELS[ev.shiftType]}</span>
                </div>
                <h2 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 800 }}>{ev.dilemmaTitle}</h2>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-muted)" }}>{ev.summary}</p>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  Source : {ev.sourceTitle}{" "}
                  {ev.sourceUrl && (
                    <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer" className="app-footer-link">
                      Consulter <span aria-hidden="true">↗</span>
                      <span className="sr-only"> (nouvel onglet)</span>
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
            Droit de réponse et précisions d&apos;équipe de campagne
          </h2>
          {replies.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-muted)" }}>
              Aucun droit de réponse publié pour ce profil à ce jour. Toute équipe de campagne peut
              transmettre une rectification sourcée, publiée sous 24 h en période électorale.
            </p>
          ) : (
            replies.map((reply, idx) => (
              <article key={`${reply.date}-${idx}`} className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 700 }}>
                  {reply.author} · {reply.date}
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem" }}>{reply.text}</p>
                {reply.sourceUrl && (
                  <a href={reply.sourceUrl} target="_blank" rel="noopener noreferrer" className="app-footer-link" style={{ fontSize: "0.78rem" }}>
                    Document officiel <span aria-hidden="true">↗</span>
                    <span className="sr-only"> (nouvel onglet)</span>
                  </a>
                )}
              </article>
            ))
          )}
          <div>
            <a
              href={buildRightOfReplyUrl({ candidateId: candidate.id, datasetVersion: core.version })}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
              style={{ textDecoration: "none" }}
            >
              Soumettre une précision ou un droit de réponse <span aria-hidden="true">↗</span>
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
