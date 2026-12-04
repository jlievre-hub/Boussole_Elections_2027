import type { CSSProperties } from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import type { Axis, Dilemma } from "../../types/election";

interface QuizScreenProps {
  dilemma: Dilemma;
  axis: Axis;
  currentIndex: number;
  totalCount: number;
  selectedOptionId: string | null;
  isAdvancing: boolean;
  isAdvancePaused: boolean;
  advanceProgress: number;
  onSelectOption: (dilemmaId: string, optionId: string) => void;
  onCancelAdvance: () => void;
  onPauseAdvance: () => void;
  onResumeAdvance: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onNext: () => void;
}

/**
 * Distraction-free dilemma screen using large numbered choice tiles, keyboard
 * shortcuts [1-4], and axis-colored primary controls with inline gauge advance.
 */
export function QuizScreen({
  dilemma,
  axis,
  currentIndex,
  totalCount,
  selectedOptionId,
  isAdvancing,
  isAdvancePaused,
  advanceProgress,
  onSelectOption,
  onCancelAdvance,
  onPauseAdvance,
  onResumeAdvance,
  onPrev,
  onSkip,
  onNext,
}: QuizScreenProps) {
  const isLast = currentIndex === totalCount - 1;
  const nextLabel = isLast ? "Découvrir mon profil →" : "Suivant →";
  // Show "⏸ Pause" while filling off-hover so pause-on-hover is discoverable,
  // then revert to nextLabel on hover to show clicking still advances.
  const gaugeLabel = isAdvancing && !isAdvancePaused ? "⏸ Pause" : nextLabel;
  const progressText =
    currentIndex === 0
      ? "C'est parti !"
      : currentIndex === Math.floor(totalCount / 2)
        ? "Déjà à mi-parcours !"
        : isLast
          ? "Dernier arbitrage !"
          : "À votre rythme";

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.5rem",
        }}
      >
        <AxisBadge axis={axis} label={dilemma.themeLabel} />
        <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-muted)" }}>
          Situation {currentIndex + 1} / {totalCount} · {progressText} · Touches [1–4]
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.65rem", fontWeight: 800, lineHeight: 1.25 }}>
          {dilemma.title}
        </h1>
        <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-muted)" }}>
          {dilemma.context}
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label={dilemma.title}
        style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
      >
        {dilemma.options.map((option, idx) => {
          const isSelected = selectedOptionId === option.id;
          const tileStyle = {
            "--tile-accent": `var(${axis.colorVar})`,
          } as CSSProperties;

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-selected={isSelected}
              className="choice-tile"
              style={tileStyle}
              onClick={() => onSelectOption(dilemma.id, option.id)}
            >
              <span className="choice-index">0{idx + 1}</span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.94rem", fontWeight: 600, lineHeight: 1.45 }}>
                  {option.label}
                </span>
                {isSelected && (
                  <span className="choice-selected-label">
                    Choisi ✓
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          paddingTop: "1rem",
          borderTop: "var(--border-width) solid var(--border)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={currentIndex === 0}
            onClick={onPrev}
          >
            ← Précédent
          </button>
          <button type="button" className="btn-ghost" onClick={onSkip}>
            Passer / Sans avis
          </button>
        </div>

        <div
          onMouseEnter={onPauseAdvance}
          onMouseLeave={onResumeAdvance}
          style={{
            display: "inline-flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "0.5rem",
          }}
        >
          {isAdvancing && (
            <button
              type="button"
              className="btn-cancel-gauge"
              onClick={onCancelAdvance}
              aria-label="Annuler la réponse sélectionnée et stopper le passage automatique"
            >
              ✕ Annuler
            </button>
          )}
          <button
            type="button"
            className={[
              "btn-gauge",
              isAdvancing ? "btn-gauge--filling" : "",
              isAdvancing && isAdvancePaused ? "btn-gauge--paused" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={
              {
                "--btn-bg": `var(${axis.colorVar})`,
                "--gauge-pct": `${advanceProgress.toFixed(1)}%`,
                minWidth: isLast ? "14.5rem" : "9.25rem",
              } as CSSProperties
            }
            title={isAdvancing ? "Survolez pour mettre en pause, cliquez pour avancer immédiatement" : undefined}
            onClick={onNext}
          >
            <span>{gaugeLabel}</span>
            {isAdvancing && (
              <span className="btn-gauge-fill" aria-hidden="true">
                {gaugeLabel}
              </span>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
