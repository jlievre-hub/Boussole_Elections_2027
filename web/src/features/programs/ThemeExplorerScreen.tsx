/**
 * Thematic program explorer screen (`/programmes/:axe`).
 *
 * Groups all candidates by their chosen option on each dilemma of the selected
 * axis using the lightweight bundled `ScoringMatrix` (zero extra chunk loads).
 */

import { useMemo, type CSSProperties } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import type { AxisId, CandidateIndexEntry, CoreDataset, ScoringMatrix } from "../../types/election";

interface ThemeExplorerScreenProps {
  core: CoreDataset;
  matrix: ScoringMatrix;
  axisId: AxisId;
  onNavigate: (path: string) => void;
}

/**
 * Displays all dilemmas for one thematic axis with candidates grouped by stance.
 */
export function ThemeExplorerScreen({
  core,
  matrix,
  axisId,
  onNavigate,
}: ThemeExplorerScreenProps) {
  const activeAxis = useMemo(
    () => core.axes.find((a) => a.id === axisId) ?? core.axes[0],
    [core.axes, axisId],
  );

  const partyById = useMemo(
    () => new Map(core.parties.map((p) => [p.id, p])),
    [core.parties],
  );

  const axisDilemmas = useMemo(
    () => core.dilemmas.filter((d) => d.axisId === activeAxis.id),
    [core.dilemmas, activeAxis.id],
  );

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <span className="pill pill-solid">Explorateur par thème</span>
            <h1 style={{ margin: "0.45rem 0 0.25rem", fontSize: "1.55rem", fontWeight: 800 }}>
              {activeAxis.emoji} {activeAxis.label}
            </h1>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
              {activeAxis.description}
            </p>
          </div>

          <div className="tab-strip" role="navigation" aria-label="Choisir un thème">
            {core.axes.map((ax) => {
              const selected = ax.id === activeAxis.id;
              return (
                <button
                  key={ax.id}
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  className={selected ? "pill pill-solid" : "btn-secondary"}
                  style={{ cursor: "pointer" }}
                  onClick={() => onNavigate(`/programmes/${ax.id}`)}
                >
                  {ax.emoji} {ax.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {axisDilemmas.map((dilemma, idx) => {
          const byOption = new Map<string, CandidateIndexEntry[]>();
          for (const opt of dilemma.options) byOption.set(opt.id, []);
          const unpositioned: CandidateIndexEntry[] = [];

          for (const cand of core.candidates) {
            const entry = matrix.entries[cand.id]?.[dilemma.id];
            if (
              entry &&
              entry.primaryOptionId &&
              (entry.stanceStatus === "positioned" || entry.stanceStatus === "compromise") &&
              byOption.has(entry.primaryOptionId)
            ) {
              byOption.get(entry.primaryOptionId)!.push(cand);
            } else {
              unpositioned.push(cand);
            }
          }

          return (
            <article key={dilemma.id} className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <AxisBadge axis={activeAxis} label={`${dilemma.themeLabel} · #${idx + 1}`} />
                <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800 }}>
                  {dilemma.title}
                </h2>
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>
                  {dilemma.context}
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                {dilemma.options.map((opt) => {
                  const supporters = byOption.get(opt.id) ?? [];
                  return (
                    <div
                      key={opt.id}
                      className="card-subtle"
                      style={{
                        borderLeft: `3px solid var(${activeAxis.colorVar})`,
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.45rem",
                      }}
                    >
                      <div style={{ fontSize: "0.85rem", fontWeight: 700 }}>{opt.label}</div>
                      {supporters.length === 0 ? (
                        <span style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                          Aucun candidat positionné sur cette option.
                        </span>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                          {supporters.map((cand) => {
                            const party = partyById.get(cand.partyId);
                            const chipStyle = party
                              ? ({ "--badge-color": party.colorHex } as CSSProperties)
                              : undefined;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                className="btn-secondary"
                                style={{
                                  padding: "0.28rem 0.65rem",
                                  fontSize: "0.76rem",
                                  ...chipStyle,
                                }}
                                onClick={() => onNavigate(`/candidats/${cand.slug}`)}
                              >
                                {party && (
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
                                )}
                                <span>{cand.shortName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {unpositioned.length > 0 && (
                  <div className="card-subtle" style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-muted)" }}>
                      Non positionnés / programme en attente ({unpositioned.length})
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      {unpositioned.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          className="btn-ghost"
                          style={{ padding: "0.25rem 0.55rem", fontSize: "0.76rem" }}
                          onClick={() => onNavigate(`/candidats/${cand.slug}`)}
                        >
                          {cand.shortName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
