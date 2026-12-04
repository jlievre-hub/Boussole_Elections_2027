import { useMemo, type CSSProperties } from "react";
import { AxisRibbon } from "../../components/ui/AxisRibbon";
import { SolidButton } from "../../components/ui/SolidButton";
import type { QuizMode } from "../../hooks/useQuizSession";
import type { AxisId, ElectionDataset } from "../../types/election";

interface HomeScreenProps {
  dataset: ElectionDataset;
  selectedAxes: AxisId[];
  selectedFullCount: number;
  onToggleAxis: (axisId: AxisId) => void;
  onSelectAllAxes: () => void;
  onClearAxes: () => void;
  onStartQuiz: (mode: QuizMode) => void;
}

/**
 * Focused single-column landing screen with interactive category selection,
 * dynamic start actions, and a non-interactive methodology overview.
 */
export function HomeScreen({
  dataset,
  selectedAxes,
  selectedFullCount,
  onToggleAxis,
  onSelectAllAxes,
  onClearAxes,
  onStartQuiz,
}: HomeScreenProps) {
  const countsByAxis = useMemo(() => {
    const map = new Map<AxisId, number>();
    for (const d of dataset.dilemmas) {
      map.set(d.axisId, (map.get(d.axisId) ?? 0) + 1);
    }
    return map;
  }, [dataset.dilemmas]);

  const allSelected = selectedAxes.length === dataset.axes.length;
  const noneSelected = selectedAxes.length === 0;
  const pluralS = selectedFullCount > 1 ? "s" : "";

  const primaryCtaLabel = noneSelected
    ? "Sélectionnez au moins un thème"
    : allSelected
      ? `Commencer les ${selectedFullCount} situations →`
      : `Commencer les ${selectedFullCount} situation${pluralS} choisie${pluralS} →`;

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div className="card">
        <AxisRibbon axes={dataset.axes} />

        <div
          className="card-padded"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: "1.25rem",
          }}
        >
          <div style={{ maxWidth: "36rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <h1 style={{ margin: 0, fontSize: "1.85rem", fontWeight: 800, lineHeight: 1.2 }}>
              Découvre qui défend vraiment tes idées en 2027
            </h1>
            <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.98rem" }}>
              Réponds à des situations concrètes sans étiquette partisane, sur tout le programme ou
              uniquement sur les thèmes qui t'importent.
            </p>
          </div>

          {/* Interactive category selector */}
          <div
            style={{
              width: "100%",
              maxWidth: "38rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.65rem",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.5rem",
                fontSize: "0.82rem",
                color: "var(--text-muted)",
              }}
            >
              <span>
                Thèmes inclus ({selectedAxes.length}/{dataset.axes.length} · {selectedFullCount}{" "}
                situation{pluralS})
              </span>
              <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "0.45rem" }}>
                {!allSelected && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0.28rem 0.72rem", fontSize: "0.76rem" }}
                    onClick={onSelectAllAxes}
                  >
                    Tout sélectionner
                  </button>
                )}
                {!noneSelected && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0.28rem 0.72rem", fontSize: "0.76rem" }}
                    onClick={onClearAxes}
                  >
                    Tout désélectionner
                  </button>
                )}
              </span>
            </div>

            <div
              role="group"
              aria-label="Sélection des thèmes"
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "0.5rem",
              }}
            >
              {dataset.axes.map((axis) => {
                const isSelected = selectedAxes.includes(axis.id);
                const count = countsByAxis.get(axis.id) ?? 0;
                const style = {
                  "--badge-color": `var(${axis.colorVar})`,
                } as CSSProperties;

                return (
                  <button
                    key={axis.id}
                    type="button"
                    aria-pressed={isSelected}
                    className="axis-toggle"
                    style={style}
                    onClick={() => onToggleAxis(axis.id)}
                  >
                    <span aria-hidden="true">{isSelected ? "✓" : "+"}</span>
                    <span aria-hidden="true">{axis.emoji}</span>
                    <span>
                      {axis.label} ({count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "0.75rem",
              paddingTop: "0.35rem",
            }}
          >
            <SolidButton disabled={noneSelected} onClick={() => onStartQuiz("full")}>
              {primaryCtaLabel}
            </SolidButton>
            {!noneSelected && selectedFullCount > selectedAxes.length && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onStartQuiz("quick")}
              >
                Mode rapide ({selectedAxes.length} situation{selectedAxes.length > 1 ? "s" : ""} · 1
                par thème)
              </button>
            )}
          </div>

          <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-muted)", maxWidth: "34rem" }}>
            {dataset.disclaimer}
          </p>
        </div>
      </div>

      <aside
        aria-labelledby="home-method-heading"
        style={{
          borderTop: "var(--border-width) solid var(--border)",
          paddingTop: "1.25rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.9rem",
        }}
      >
        <h2
          id="home-method-heading"
          style={{
            margin: 0,
            fontSize: "0.75rem",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "var(--text-muted)",
          }}
        >
          À propos de la méthode
        </h2>

        <div className="grid-3" style={{ gap: "1.15rem" }}>
          <div style={{ borderLeft: "3px solid var(--axis-economie)", paddingLeft: "0.85rem" }}>
            <h3 style={{ margin: "0 0 0.3rem", fontSize: "0.88rem", fontWeight: 700 }}>
              Programmes et actes sourcés
            </h3>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Chaque position s'appuie sur des extraits datés de programmes, votes publics et
              propositions de loi.
            </p>
          </div>

          <div style={{ borderLeft: "3px solid var(--axis-institutions)", paddingLeft: "0.85rem" }}>
            <h3 style={{ margin: "0 0 0.3rem", fontSize: "0.88rem", fontWeight: 700 }}>
              Promesse vs Pratique
            </h3>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Les écarts entre annonces de campagne et scrutins passés ainsi que les sujets non
              tranchés sont signalés.
            </p>
          </div>

          <div style={{ borderLeft: "3px solid var(--axis-ecologie)", paddingLeft: "0.85rem" }}>
            <h3 style={{ margin: "0 0 0.3rem", fontSize: "0.88rem", fontWeight: 700 }}>
              Calcul local · 0 donnée envoyée
            </h3>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)" }}>
              Vos réponses restent dans votre navigateur : aucune donnée politique n'est transmise ni
              stockée (RGPD/CNIL).
            </p>
          </div>
        </div>
      </aside>
    </section>
  );
}
