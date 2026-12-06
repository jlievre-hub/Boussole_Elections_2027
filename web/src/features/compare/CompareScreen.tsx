/**
 * Head-to-head candidate comparison screen (`/comparer/:a/:b`).
 *
 * Defaults to highlighting *Divergences clés*, with dedicated tabs for
 * *Points communs*, *Mes priorités ★* (user-weighted `×2` dilemmas), and all
 * dilemmas. Lazily loads both candidates' `positions.json` chunks.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import { BipolarGaugeList } from "../../components/ui/BipolarGaugeList";
import { ConsistencyBadge } from "../../components/ui/ConsistencyBadge";
import { loadCandidatePositions } from "../../data/loadDataset";
import type {
  CandidatePosition,
  CoreDataset,
  DilemmaWeight,
} from "../../types/election";
import { LoadingView } from "../states/StateViews";

interface CompareScreenProps {
  core: CoreDataset;
  slugA: string;
  slugB: string;
  answers: Record<string, string | null>;
  weights: Record<string, DilemmaWeight>;
  onNavigate: (path: string) => void;
}

type CompareTab = "divergences" | "common" | "priorities" | "all";

/**
 * Side-by-side comparison of two candidates across all 30 dilemmas.
 */
export function CompareScreen({
  core,
  slugA,
  slugB,
  answers,
  weights,
  onNavigate,
}: CompareScreenProps) {
  const [tab, setTab] = useState<CompareTab>("divergences");
  const [posA, setPosA] = useState<Record<string, CandidatePosition> | null>(null);
  const [posB, setPosB] = useState<Record<string, CandidatePosition> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const tabRefs = useRef<Record<CompareTab, HTMLButtonElement | null>>({
    divergences: null,
    common: null,
    priorities: null,
    all: null,
  });

  const COMPARE_TABS: readonly CompareTab[] = ["divergences", "common", "priorities", "all"];

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, current: CompareTab) {
    const idx = COMPARE_TABS.indexOf(current);
    let next: CompareTab | null = null;
    if (event.key === "ArrowRight") next = COMPARE_TABS[(idx + 1) % COMPARE_TABS.length];
    else if (event.key === "ArrowLeft") {
      next = COMPARE_TABS[(idx - 1 + COMPARE_TABS.length) % COMPARE_TABS.length];
    } else if (event.key === "Home") next = COMPARE_TABS[0];
    else if (event.key === "End") next = COMPARE_TABS[COMPARE_TABS.length - 1];

    if (next) {
      event.preventDefault();
      setTab(next);
      tabRefs.current[next]?.focus();
    }
  }

  const candA = useMemo(
    () =>
      core.candidates.find((c) => c.slug === slugA || c.id === slugA) ??
      core.candidates[0],
    [core.candidates, slugA],
  );

  const candB = useMemo(
    () =>
      core.candidates.find((c) => c.slug === slugB || c.id === slugB) ??
      core.candidates[1] ??
      core.candidates[0],
    [core.candidates, slugB],
  );

  const axisById = useMemo(
    () => new Map(core.axes.map((a) => [a.id, a])),
    [core.axes],
  );

  useEffect(() => {
    if (!candA || !candB) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      loadCandidatePositions(candA.id, core),
      loadCandidatePositions(candB.id, core),
    ]).then(([resA, resB]) => {
      if (cancelled) return;
      setLoading(false);
      setPosA(resA.ok ? resA.data.positions : null);
      setPosB(resB.ok ? resB.data.positions : null);
      const errs = [
        !resA.ok ? resA.error : null,
        !resB.ok ? resB.error : null,
      ].filter(Boolean);
      if (errs.length > 0) {
        setLoadError(errs.join(" · "));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [candA, candB, core]);

  const classified = useMemo(() => {
    const divergences: typeof core.dilemmas = [];
    const common: typeof core.dilemmas = [];
    const priorities: typeof core.dilemmas = [];

    for (const d of core.dilemmas) {
      const a = posA?.[d.id];
      const b = posB?.[d.id];
      if (weights[d.id] === 2) priorities.push(d);

      if (a?.primaryOptionId && b?.primaryOptionId) {
        if (a.primaryOptionId === b.primaryOptionId) {
          common.push(d);
        } else {
          divergences.push(d);
        }
      } else {
        divergences.push(d);
      }
    }
    return { divergences, common, priorities };
  }, [core.dilemmas, posA, posB, weights]);

  const activeList =
    tab === "divergences"
      ? classified.divergences
      : tab === "common"
        ? classified.common
        : tab === "priorities"
          ? classified.priorities
          : core.dilemmas;

  if (!candA || !candB) return null;

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <span className="pill pill-solid">Comparateur face-à-face</span>
            <h1 style={{ margin: "0.45rem 0 0.25rem", fontSize: "1.5rem", fontWeight: 800 }}>
              {candA.shortName} vs {candB.shortName}
            </h1>
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-muted)" }}>
              Comparez directement les arbitrages, promesses et pratiques parlementaires de deux
              profils sur les 30 situations.
            </p>
          </div>

          <div className="grid-2">
            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Profil A
              <select
                value={candA.slug}
                onChange={(e) => onNavigate(`/comparer/${e.target.value}/${candB.slug}`)}
                className="form-control"
              >
                {core.candidates.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Profil B
              <select
                value={candB.slug}
                onChange={(e) => onNavigate(`/comparer/${candA.slug}/${e.target.value}`)}
                className="form-control"
              >
                {core.candidates.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <BipolarGaugeList
            axes={core.axes}
            userAxes={candA.axes}
            candidateAxes={candB.axes}
            candidateName={candB.shortName}
            primaryLabel={candA.shortName}
            secondaryLabel={candB.shortName}
          />
        </div>
      </div>

      {/* Complete ARIA tablist with keyboard navigation */}
      <div className="tab-strip" role="tablist" aria-label="Filtrer la comparaison">
        <button
          ref={(el) => { tabRefs.current.divergences = el; }}
          id="compare-tab-divergences"
          type="button"
          role="tab"
          aria-selected={tab === "divergences"}
          aria-controls="compare-tabpanel"
          tabIndex={tab === "divergences" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "divergences")}
          onClick={() => setTab("divergences")}
        >
          Divergences clés ({classified.divergences.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.common = el; }}
          id="compare-tab-common"
          type="button"
          role="tab"
          aria-selected={tab === "common"}
          aria-controls="compare-tabpanel"
          tabIndex={tab === "common" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "common")}
          onClick={() => setTab("common")}
        >
          Points communs ({classified.common.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.priorities = el; }}
          id="compare-tab-priorities"
          type="button"
          role="tab"
          aria-selected={tab === "priorities"}
          aria-controls="compare-tabpanel"
          tabIndex={tab === "priorities" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "priorities")}
          onClick={() => setTab("priorities")}
        >
          Mes priorités ★ ({classified.priorities.length})
        </button>
        <button
          ref={(el) => { tabRefs.current.all = el; }}
          id="compare-tab-all"
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          aria-controls="compare-tabpanel"
          tabIndex={tab === "all" ? 0 : -1}
          className="cand-tab"
          onKeyDown={(e) => handleTabKeyDown(e, "all")}
          onClick={() => setTab("all")}
        >
          Toutes ({core.dilemmas.length})
        </button>
      </div>

      <div id="compare-tabpanel" role="tabpanel" aria-labelledby={`compare-tab-${tab}`}>
      {loading ? (
        <LoadingView label="Chargement des positions comparées…" />
      ) : loadError ? (
        <div role="alert" className="card card-padded" style={{ borderColor: "var(--status-error)" }}>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--status-error)" }}>
            {loadError}
          </p>
        </div>
      ) : activeList.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
            {tab === "priorities"
              ? "Vous n'avez marqué aucun sujet comme prioritaire (★ ×2) dans le questionnaire."
              : "Aucune situation dans cette catégorie pour ce duo."}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {activeList.map((dilemma) => {
            const axis = axisById.get(dilemma.axisId) ?? core.axes[0];
            const a = posA?.[dilemma.id];
            const b = posB?.[dilemma.id];
            const optA = a?.primaryOptionId
              ? dilemma.options.find((o) => o.id === a.primaryOptionId)
              : null;
            const optB = b?.primaryOptionId
              ? dilemma.options.find((o) => o.id === b.primaryOptionId)
              : null;
            const userOptId = answers[dilemma.id];
            const userOpt = userOptId
              ? dilemma.options.find((o) => o.id === userOptId)
              : null;

            return (
              <article key={dilemma.id} className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.45rem" }}>
                  <AxisBadge axis={axis} label={dilemma.themeLabel} />
                  {weights[dilemma.id] === 2 && (
                    <span className="pill pill-solid">★ Priorité ×2</span>
                  )}
                </div>
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>
                  {dilemma.title}
                </h2>
                {userOpt && (
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    <strong>Votre choix :</strong> {userOpt.label}
                  </p>
                )}

                <div className="grid-2">
                  <div className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.35rem", alignItems: "center" }}>
                      <strong style={{ fontSize: "0.85rem" }}>{candA.shortName}</strong>
                      {a && <ConsistencyBadge status={a.consistency} />}
                    </div>
                    <p style={{ margin: 0, fontSize: "0.84rem", fontWeight: 600 }}>
                      {optA ? optA.label : (a?.absenceNote ?? "Non positionné")}
                    </p>
                    {a?.promises[0] && (
                      <p style={{ margin: 0, fontSize: "0.77rem", color: "var(--text-muted)" }}>
                        {a.promises[0].summary}
                      </p>
                    )}
                  </div>

                  <div className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.35rem", alignItems: "center" }}>
                      <strong style={{ fontSize: "0.85rem" }}>{candB.shortName}</strong>
                      {b && <ConsistencyBadge status={b.consistency} />}
                    </div>
                    <p style={{ margin: 0, fontSize: "0.84rem", fontWeight: 600 }}>
                      {optB ? optB.label : (b?.absenceNote ?? "Non positionné")}
                    </p>
                    {b?.promises[0] && (
                      <p style={{ margin: 0, fontSize: "0.77rem", color: "var(--text-muted)" }}>
                        {b.promises[0].summary}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>
    </section>
  );
}
