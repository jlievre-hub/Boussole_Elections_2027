/**
 * Filterable directory of candidates and political parties (`/candidats`).
 *
 * Accessible directly from top navigation without taking the quiz; scales
 * cleanly from the 6 pilot profiles to 14+ real 2027 presidential candidates.
 */

import { useMemo, useState } from "react";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import type { CandidacyStatus, CoreDataset } from "../../types/election";

interface CandidatesScreenProps {
  core: CoreDataset;
  onNavigate: (path: string) => void;
}

const CANDIDACY_STATUS_LABELS: Record<CandidacyStatus, string> = {
  pilot_sample: "Échantillon pilote",
  potential: "Candidature pressentie",
  declared: "Candidature déclarée",
  primary: "Primaire / investiture",
  sponsored_500: "500 parrainages atteints",
  official: "Liste officielle Conseil const.",
  withdrawn: "Candidature retirée",
};

/**
 * Displays a searchable and filterable grid of candidates and parties.
 */
export function CandidatesScreen({ core, onNavigate }: CandidatesScreenProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CandidacyStatus | "all">("all");
  const [partyFilter, setPartyFilter] = useState<string>("all");

  const partyById = useMemo(
    () => new Map(core.parties.map((p) => [p.id, p])),
    [core.parties],
  );

  const availableStatuses = useMemo(() => {
    const set = new Set<CandidacyStatus>();
    for (const c of core.candidates) set.add(c.candidacyStatus);
    return Array.from(set);
  }, [core.candidates]);

  const filteredCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return core.candidates.filter((c) => {
      if (statusFilter !== "all" && c.candidacyStatus !== statusFilter) return false;
      if (partyFilter !== "all" && c.partyId !== partyFilter) return false;
      if (!q) return true;
      const party = partyById.get(c.partyId);
      const haystack = `${c.name} ${c.shortName} ${c.tagline} ${party?.name ?? ""} ${party?.acronym ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [core.candidates, statusFilter, partyFilter, query, partyById]);

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.35rem" }}>
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <span className="pill pill-solid">Annuaire public · {core.version}</span>
            <h1 style={{ margin: "0.45rem 0 0.25rem", fontSize: "1.55rem", fontWeight: 800 }}>
              Candidats, blocs et partis ({core.candidates.length})
            </h1>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
              Consultez librement les positions sourcées, mesures de programme et bilans
              parlementaires ({core.periodAnalyzed}) sans obligation de répondre au questionnaire.
            </p>
          </div>

          {/* Search & filters */}
          <div className="grid-3">
            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Rechercher un profil ou parti
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom, parti, sigle…"
                className="form-control"
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Statut de candidature
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CandidacyStatus | "all")}
                className="form-control"
              >
                <option value="all">Tous les statuts ({core.candidates.length})</option>
                {availableStatuses.map((status) => (
                  <option key={status} value={status}>
                    {CANDIDACY_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Parti ou formation
              <select
                value={partyFilter}
                onChange={(e) => setPartyFilter(e.target.value)}
                className="form-control"
              >
                <option value="all">Toutes les formations ({core.parties.length})</option>
                {core.parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.acronym} — {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {filteredCandidates.length === 0 ? (
        <div className="card card-padded" style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
            Aucun profil ne correspond à votre recherche.
          </p>
        </div>
      ) : (
        <div className="grid-2">
          {filteredCandidates.map((cand) => {
            const party = partyById.get(cand.partyId);
            const otherSlug =
              core.candidates.find((c) => c.slug !== cand.slug)?.slug ?? cand.slug;

            return (
              <article
                key={cand.id}
                className="card card-padded"
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.85rem" }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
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
                        {party.acronym}
                      </span>
                    )}
                    <span className="pill status-aligned" style={{ fontSize: "0.72rem" }}>
                      {CANDIDACY_STATUS_LABELS[cand.candidacyStatus]}
                    </span>
                    {typeof cand.endorsementsCount === "number" && (
                      <span className="pill status-nuanced" style={{ fontSize: "0.72rem" }}>
                        {cand.endorsementsCount} parrainages
                      </span>
                    )}
                  </div>

                  <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>
                    {cand.name}
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--text-muted)" }}>
                    {cand.tagline}
                  </p>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    <span>
                      Couverture : <strong>{cand.coverageStats.positionedCount}/{cand.coverageStats.totalDilemmas}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Écarts relevés : <strong>{cand.coverageStats.gapDetectedCount}</strong>
                    </span>
                    <span>·</span>
                    <span>Màj {cand.lastVerifiedAt}</span>
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                  <button
                    type="button"
                    className="btn-solid"
                    style={{ padding: "0.48rem 1rem", fontSize: "0.82rem" }}
                    onClick={() => onNavigate(`/candidats/${cand.slug}`)}
                  >
                    Voir la fiche →
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onNavigate(`/comparer/${cand.slug}/${otherSlug}`)}
                  >
                    Comparer
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
