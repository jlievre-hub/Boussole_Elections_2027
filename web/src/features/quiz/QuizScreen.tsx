/**
 * Distraction-free dilemma screen with unbiased shuffled options, `★ ×2`
 * weighting toggle, clean progressbar + tactile accessible navigation drawer,
 * WAI-ARIA radiogroup arrow-key focus navigation, dilemma-change screen-reader
 * announcement + heading focus, and strictly separated Pause vs Next controls.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AxisBadge } from "../../components/ui/AxisBadge";
import { isDialogBackdropClick } from "../../components/ui/dialogUtils";
import type { Axis, Dilemma, DilemmaOption, DilemmaWeight } from "../../types/election";

interface QuizScreenProps {
  dilemma: Dilemma;
  shuffledOptions: DilemmaOption[];
  axis: Axis;
  allAxes: Axis[];
  activeDilemmas: Dilemma[];
  answers: Record<string, string | null>;
  weights: Record<string, DilemmaWeight>;
  currentIndex: number;
  totalCount: number;
  selectedOptionId: string | null;
  isDoubleWeight: boolean;
  isAdvancing: boolean;
  isAdvancePaused: boolean;
  isManualPaused: boolean;
  advanceProgress: number;
  onSelectOption: (dilemmaId: string, optionId: string) => void;
  onToggleWeight: (dilemmaId: string) => void;
  onCancelAdvance: () => void;
  onPauseAdvance: () => void;
  onResumeAdvance: () => void;
  onToggleManualPause: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onNext: () => void;
  onJumpTo: (index: number) => void;
}

/**
 * Interactive quiz screen presenting one concrete policy dilemma at a time.
 */
export function QuizScreen({
  dilemma,
  shuffledOptions,
  axis,
  allAxes,
  activeDilemmas,
  answers,
  weights,
  currentIndex,
  totalCount,
  selectedOptionId,
  isDoubleWeight,
  isAdvancing,
  isAdvancePaused,
  isManualPaused,
  advanceProgress,
  onSelectOption,
  onToggleWeight,
  onCancelAdvance,
  onPauseAdvance,
  onResumeAdvance,
  onToggleManualPause,
  onPrev,
  onSkip,
  onNext,
  onJumpTo,
}: QuizScreenProps) {
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const prevDilemmaIdRef = useRef<string>(dilemma.id);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [focusedOptionIdx, setFocusedOptionIdx] = useState(0);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen && !dlg.open) {
      dlg.showModal();
    } else if (!drawerOpen && dlg.open) {
      dlg.close();
    }
  }, [drawerOpen]);

  // Keep roving focus index synchronized with current selection without disturbing focus on click.
  useEffect(() => {
    const selectedIdx = shuffledOptions.findIndex((o) => o.id === selectedOptionId);
    setFocusedOptionIdx(selectedIdx >= 0 ? selectedIdx : 0);
  }, [shuffledOptions, selectedOptionId]);

  // Announce and move focus to the heading ONLY when navigating to a different dilemma.
  useEffect(() => {
    if (prevDilemmaIdRef.current === dilemma.id) return;
    prevDilemmaIdRef.current = dilemma.id;

    setAnnouncement(`Situation ${currentIndex + 1} sur ${totalCount} : ${dilemma.title}`);
    const rafId = window.requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: false });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [dilemma.id, dilemma.title, currentIndex, totalCount]);

  const isLast = currentIndex === totalCount - 1;
  const nextLabel = isLast ? "Découvrir mon profil →" : "Suivant →";
  const progressPct = totalCount > 0 ? Math.round(((currentIndex + 1) / totalCount) * 100) : 0;
  const answeredCount = useMemo(
    () => activeDilemmas.filter((d) => Boolean(answers[d.id])).length,
    [activeDilemmas, answers],
  );

  // Group active dilemmas by axis for the accessible navigation drawer.
  const groupedByAxis = useMemo(() => {
    const groups: Array<{ axis: Axis; items: Array<{ dilemma: Dilemma; index: number }> }> = [];
    for (const ax of allAxes) {
      const items: Array<{ dilemma: Dilemma; index: number }> = [];
      activeDilemmas.forEach((d, index) => {
        if (d.axisId === ax.id) {
          items.push({ dilemma: d, index });
        }
      });
      if (items.length > 0) {
        groups.push({ axis: ax, items });
      }
    }
    return groups;
  }, [allAxes, activeDilemmas]);

  const progressText =
    currentIndex === 0
      ? "C'est parti"
      : currentIndex === Math.floor(totalCount / 2)
        ? "Mi-parcours"
        : isLast
          ? "Dernier arbitrage"
          : "À votre rythme";

  /**
   * Implements WAI-ARIA roving focus navigation across `[role="radio"]` items
   * without triggering auto-advance on arrow movement (Space/Enter commits).
   */
  function handleRadioKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    const count = shuffledOptions.length;
    if (count === 0) return;

    let nextIdx: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIdx = (idx + 1) % count;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = count - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      setFocusedOptionIdx(nextIdx);
      optionRefs.current[nextIdx]?.focus();
    }
  }

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.35rem" }}>
      {/* Permanently mounted live region announcing situation changes for screen readers. */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {/* Clean accessible progressbar + tactile >=44px drawer trigger */}
      <div className="quiz-progress-header">
        <div className="quiz-progress-top">
          <button
            type="button"
            className="btn-secondary quiz-drawer-trigger"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <span>
              Situation {currentIndex + 1} / {totalCount} ▾
            </span>
          </button>

          <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)" }}>
            {answeredCount} répondue{answeredCount > 1 ? "s" : ""} · {progressText}
            <span className="keyboard-hint"> · Touches [1–{shuffledOptions.length}]</span>
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Progression dans le questionnaire"
          aria-valuenow={currentIndex + 1}
          aria-valuemin={1}
          aria-valuemax={Math.max(1, totalCount)}
          aria-valuetext={`Situation ${currentIndex + 1} sur ${totalCount}`}
          className="quiz-progressbar-track"
        >
          <div
            className="quiz-progressbar-fill"
            style={
              {
                width: `${progressPct}%`,
                "--progress-bg": `var(${axis.colorVar})`,
              } as CSSProperties
            }
          />
        </div>
      </div>

      {/* Axis badge + Priority double-weight toggle */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.6rem",
        }}
      >
        <AxisBadge axis={axis} label={dilemma.themeLabel} />

        <button
          type="button"
          className={isDoubleWeight ? "pill pill-solid weight-toggle" : "btn-secondary weight-toggle"}
          aria-pressed={isDoubleWeight}
          onClick={() => onToggleWeight(dilemma.id)}
        >
          <span aria-hidden="true">{isDoubleWeight ? "★" : "☆"}</span>
          <span>Ce sujet compte double (×2)</span>
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          style={{ margin: 0, fontSize: "1.6rem", fontWeight: 800, lineHeight: 1.25 }}
        >
          {dilemma.title}
        </h1>
        <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--text-muted)" }}>
          {dilemma.context}
        </p>
      </div>

      {/* Shuffled choice tiles with roving tabIndex + arrow focus navigation */}
      <div
        role="radiogroup"
        aria-label={dilemma.title}
        style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
      >
        {shuffledOptions.map((option, idx) => {
          const isSelected = selectedOptionId === option.id;
          const tileStyle = {
            "--tile-accent": `var(${axis.colorVar})`,
          } as CSSProperties;

          return (
            <button
              key={option.id}
              ref={(el) => {
                optionRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={idx === focusedOptionIdx ? 0 : -1}
              data-selected={isSelected}
              className="choice-tile"
              style={tileStyle}
              onFocus={() => setFocusedOptionIdx(idx)}
              onKeyDown={(e) => handleRadioKeyDown(e, idx)}
              onClick={() => onSelectOption(dilemma.id, option.id)}
            >
              <span className="choice-index">0{idx + 1}</span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                }}
              >
                <span style={{ fontSize: "0.94rem", fontWeight: 600, lineHeight: 1.45 }}>
                  {option.label}
                </span>
                {isSelected && <span className="choice-selected-label">Choisi ✓</span>}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom navigation bar: manual Pause/Cancel kept strictly separate from hover-only Next gauge */}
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
          style={{
            display: "inline-flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "0.5rem",
          }}
        >
          {isAdvancing && (
            <>
              <button
                type="button"
                className="btn-secondary"
                aria-pressed={isManualPaused}
                onClick={onToggleManualPause}
              >
                {isManualPaused ? "▶ Reprendre" : "⏸ Pause"}
              </button>
              <button
                type="button"
                className="btn-cancel-gauge"
                onClick={onCancelAdvance}
                aria-label="Annuler la réponse sélectionnée et stopper le passage automatique"
              >
                ✕ Annuler
              </button>
            </>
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
                // Pass --axis-btn-bg instead of --btn-bg so colorblind/high-contrast CSS overrides win.
                "--axis-btn-bg": `var(${axis.colorVar})`,
                "--gauge-pct": `${advanceProgress.toFixed(1)}%`,
                minWidth: isLast ? "14rem" : "9.25rem",
              } as CSSProperties
            }
            onMouseEnter={onPauseAdvance}
            onMouseLeave={onResumeAdvance}
            onClick={onNext}
          >
            <span>{nextLabel}</span>
            {isAdvancing && (
              <span className="btn-gauge-fill" aria-hidden="true">
                {nextLabel}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Accessible situation summary drawer grouped by axis */}
      <dialog
        ref={drawerRef}
        className="app-dialog"
        aria-labelledby="quiz-drawer-title"
        {...({ closedby: "any" } as Record<string, string>)}
        onClose={() => setDrawerOpen(false)}
        onClick={(e) => {
          if (isDialogBackdropClick(e)) setDrawerOpen(false);
        }}
      >
        <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              paddingBottom: "0.75rem",
              borderBottom: "var(--border-width) solid var(--border)",
            }}
          >
            <div>
              <h2 id="quiz-drawer-title" style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                Sommaire des situations ({answeredCount}/{totalCount})
              </h2>
              <p style={{ margin: "0.2rem 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                Accédez directement à n&apos;importe quel arbitrage.
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => setDrawerOpen(false)}>
              Fermer
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {groupedByAxis.map(({ axis: groupAxis, items }) => (
              <div key={groupAxis.id} style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--text-muted)" }}>
                  {groupAxis.emoji} {groupAxis.label}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  {items.map(({ dilemma: item, index }) => {
                    const isCurrent = index === currentIndex;
                    const isAnswered = Boolean(answers[item.id]);
                    const isWeighted = weights[item.id] === 2;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="drawer-dilemma-btn"
                        aria-current={isCurrent ? "step" : undefined}
                        onClick={() => {
                          onJumpTo(index);
                          setDrawerOpen(false);
                        }}
                      >
                        <span className="choice-index" style={{ marginTop: 0 }}>
                          {index + 1}
                        </span>
                        <span style={{ flex: 1, textAlign: "left", fontSize: "0.84rem", fontWeight: isCurrent ? 700 : 500 }}>
                          {item.title}
                        </span>
                        <span style={{ display: "inline-flex", gap: "0.3rem", flexShrink: 0, fontSize: "0.78rem" }}>
                          {isWeighted && (
                            <>
                              <span aria-hidden="true">★</span>
                              <span className="sr-only">Compte double</span>
                            </>
                          )}
                          <span aria-hidden="true">{isAnswered ? "✓" : "○"}</span>
                          <span className="sr-only">
                            {isAnswered ? "Répondue" : "Non répondue"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </section>
  );
}
