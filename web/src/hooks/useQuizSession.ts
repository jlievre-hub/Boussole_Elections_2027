import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeScoringReport } from "../engine/scoring";
import type { AxisId, Dilemma, ElectionDataset, ScoringReport } from "../types/election";

export type AppScreen = "home" | "quiz" | "results";
export type QuizMode = "full" | "quick";

export interface LastSelectionAction {
  dilemmaId: string;
  dilemmaTitle: string;
  dilemmaIndex: number;
  previousOptionId: string | null;
}

interface PendingAdvance {
  dilemmaId: string;
  previousOptionId: string | null;
  capturedIndex: number;
  totalCount: number;
}

const GAUGE_DURATION_MS = 1200;

/**
 * Selects either all situations belonging to `selectedAxes` ("full") or one
 * representative situation per selected axis ("quick").
 */
function selectActiveDilemmas(
  dataset: ElectionDataset,
  mode: QuizMode,
  selectedAxes: AxisId[],
): Dilemma[] {
  const allowed = new Set<AxisId>(selectedAxes);
  const filtered = dataset.dilemmas.filter((d) => allowed.has(d.axisId));
  if (mode === "full") {
    return filtered;
  }

  const seenAxes = new Set<AxisId>();
  const quick: Dilemma[] = [];
  for (const dilemma of filtered) {
    if (!seenAxes.has(dilemma.axisId)) {
      seenAxes.add(dilemma.axisId);
      quick.push(dilemma);
    }
  }
  return quick;
}

/**
 * Computes the next active category list by toggling the clicked axis in or out
 * independently (deselects only the clicked item even when all axes are active).
 */
export function computeNextSelectedAxes(prev: AxisId[], axisId: AxisId): AxisId[] {
  return prev.includes(axisId)
    ? prev.filter((id) => id !== axisId)
    : [...prev, axisId];
}

/**
 * Headless state hook driving category selection, navigation, answers,
 * gauge-based auto-advance with hover pause and inline cancel, keyboard
 * shortcuts (1-4, arrows, Cmd/Ctrl+Z), and scoped client-side scoring.
 */
export function useQuizSession(dataset: ElectionDataset | null) {
  const allAxes = useMemo<AxisId[]>(
    () => (dataset ? dataset.axes.map((a) => a.id) : []),
    [dataset],
  );

  const [screen, setScreenState] = useState<AppScreen>("home");
  const [quizMode, setQuizMode] = useState<QuizMode>("full");
  const [selectedAxes, setSelectedAxes] = useState<AxisId[]>(allAxes);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isAdvancePaused, setIsAdvancePaused] = useState(false);
  const [advanceProgress, setAdvanceProgress] = useState(0);
  const [lastAction, setLastAction] = useState<LastSelectionAction | null>(null);

  const hasInitializedAxesRef = useRef(allAxes.length > 0);
  const rafRef = useRef<number | null>(null);
  const elapsedMsRef = useRef<number>(0);
  const lastTickMsRef = useRef<number | null>(null);
  const isPausedRef = useRef<boolean>(false);
  const isAdvancingRef = useRef<boolean>(false);
  const pendingAdvanceRef = useRef<PendingAdvance | null>(null);

  const stopAdvance = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    elapsedMsRef.current = 0;
    lastTickMsRef.current = null;
    isPausedRef.current = false;
    isAdvancingRef.current = false;
    pendingAdvanceRef.current = null;
    setIsAdvancing(false);
    setIsAdvancePaused(false);
    setAdvanceProgress(0);
  }, []);

  const tick = useCallback(
    (now: number) => {
      if (!isAdvancingRef.current || !pendingAdvanceRef.current || isPausedRef.current) {
        return;
      }

      const dt = lastTickMsRef.current === null ? 0 : Math.max(0, now - lastTickMsRef.current);
      lastTickMsRef.current = now;
      elapsedMsRef.current = Math.min(GAUGE_DURATION_MS, elapsedMsRef.current + dt);

      const pct = (elapsedMsRef.current / GAUGE_DURATION_MS) * 100;
      setAdvanceProgress(pct);

      if (elapsedMsRef.current >= GAUGE_DURATION_MS) {
        const target = pendingAdvanceRef.current;
        stopAdvance();
        if (target.capturedIndex < target.totalCount - 1) {
          setCurrentIndex(target.capturedIndex + 1);
        } else {
          setScreenState("results");
        }
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [stopAdvance],
  );

  const pauseAdvance = useCallback(() => {
    if (!isAdvancingRef.current || isPausedRef.current) return;
    isPausedRef.current = true;
    setIsAdvancePaused(true);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTickMsRef.current = null;
  }, []);

  const resumeAdvance = useCallback(() => {
    if (!isAdvancingRef.current || !pendingAdvanceRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    setIsAdvancePaused(false);
    lastTickMsRef.current = null;
    rafRef.current = window.requestAnimationFrame(tick);
  }, [tick]);

  const dismissLastAction = useCallback(() => {
    stopAdvance();
    setLastAction(null);
  }, [stopAdvance]);

  // Cancel any scheduled animation frame on unmount to prevent stale updates.
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  // Initialize selectedAxes once when dataset first becomes available so intentional empty states persist.
  useEffect(() => {
    if (!hasInitializedAxesRef.current && allAxes.length > 0) {
      hasInitializedAxesRef.current = true;
      setSelectedAxes(allAxes);
    }
  }, [allAxes]);

  const activeDilemmas = useMemo(() => {
    if (!dataset) return [];
    return selectActiveDilemmas(dataset, quizMode, selectedAxes);
  }, [dataset, quizMode, selectedAxes]);

  const selectedFullCount = useMemo(() => {
    if (!dataset) return 0;
    const allowed = new Set<AxisId>(selectedAxes);
    return dataset.dilemmas.filter((d) => allowed.has(d.axisId)).length;
  }, [dataset, selectedAxes]);

  const currentDilemma = activeDilemmas[currentIndex] ?? null;

  const report: ScoringReport | null = useMemo(() => {
    if (!dataset) return null;
    // Scope scoring strictly to activeDilemmas so unselected categories never skew coverage.
    return computeScoringReport(dataset, answers, activeDilemmas);
  }, [dataset, answers, activeDilemmas]);

  const setScreen = useCallback(
    (nextScreen: AppScreen) => {
      stopAdvance();
      setScreenState(nextScreen);
    },
    [stopAdvance],
  );

  const toggleAxis = useCallback((axisId: AxisId) => {
    setSelectedAxes((prev) => computeNextSelectedAxes(prev, axisId));
    setCurrentIndex(0);
  }, []);

  const selectAllAxes = useCallback(() => {
    setSelectedAxes(allAxes);
    setCurrentIndex(0);
  }, [allAxes]);

  const clearAxes = useCallback(() => {
    setSelectedAxes([]);
    setCurrentIndex(0);
  }, []);

  const startQuiz = useCallback(
    (mode: QuizMode = "full") => {
      if (selectedAxes.length === 0) return;
      dismissLastAction();
      setQuizMode(mode);
      setCurrentIndex(0);
      setScreenState("quiz");
    },
    [selectedAxes.length, dismissLastAction],
  );

  const expandToAllAxes = useCallback(() => {
    if (!dataset) return;
    dismissLastAction();
    setSelectedAxes(allAxes);
    setQuizMode("full");
    // Jump directly to the first unanswered situation while keeping prior answers intact.
    const firstUnanswered = dataset.dilemmas.findIndex((d) => !answers[d.id]);
    setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
    setScreenState("quiz");
  }, [dataset, allAxes, answers, dismissLastAction]);

  const resetQuiz = useCallback(() => {
    dismissLastAction();
    setAnswers({});
    setSelectedAxes(allAxes);
    setCurrentIndex(0);
    setScreenState("home");
  }, [allAxes, dismissLastAction]);

  const selectOption = useCallback(
    (dilemmaId: string, optionId: string) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const capturedIndex = currentIndex;
      const totalCount = activeDilemmas.length;
      const capturedTitle =
        activeDilemmas.find((d) => d.id === dilemmaId)?.title ?? currentDilemma?.title ?? "";
      // Preserve the pre-gauge answer when switching choice before auto-advance completes.
      const previousOptionId =
        pendingAdvanceRef.current?.dilemmaId === dilemmaId
          ? pendingAdvanceRef.current.previousOptionId
          : (answers[dilemmaId] ?? null);

      setAnswers((prev) => ({ ...prev, [dilemmaId]: optionId }));
      setLastAction({
        dilemmaId,
        dilemmaTitle: capturedTitle,
        dilemmaIndex: capturedIndex,
        previousOptionId,
      });

      elapsedMsRef.current = 0;
      lastTickMsRef.current = null;
      isPausedRef.current = false;
      isAdvancingRef.current = true;
      pendingAdvanceRef.current = {
        dilemmaId,
        previousOptionId,
        capturedIndex,
        totalCount,
      };
      setIsAdvancing(true);
      setIsAdvancePaused(false);
      setAdvanceProgress(0);
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [currentIndex, activeDilemmas, currentDilemma, answers, tick],
  );

  const cancelAdvance = useCallback(() => {
    const pending = pendingAdvanceRef.current;
    stopAdvance();
    if (!pending) return;

    setAnswers((prev) => ({
      ...prev,
      [pending.dilemmaId]: pending.previousOptionId,
    }));
    setLastAction(null);
  }, [stopAdvance]);

  const cancelLastSelection = useCallback(() => {
    if (!lastAction) return;
    stopAdvance();

    setAnswers((prev) => ({
      ...prev,
      [lastAction.dilemmaId]: lastAction.previousOptionId,
    }));
    setScreenState("quiz");
    setCurrentIndex(lastAction.dilemmaIndex);
    setLastAction(null);
  }, [lastAction, stopAdvance]);

  const goNext = useCallback(() => {
    stopAdvance();
    if (currentIndex < activeDilemmas.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setScreenState("results");
    }
  }, [stopAdvance, currentIndex, activeDilemmas.length]);

  const goPrev = useCallback(() => {
    stopAdvance();
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, [stopAdvance]);

  const skipCurrent = useCallback(() => {
    stopAdvance();
    if (!currentDilemma) return;
    setAnswers((prev) => ({ ...prev, [currentDilemma.id]: null }));
    if (currentIndex < activeDilemmas.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setScreenState("results");
    }
  }, [stopAdvance, currentDilemma, currentIndex, activeDilemmas.length]);

  const jumpTo = useCallback(
    (index: number) => {
      stopAdvance();
      if (index >= 0 && index < activeDilemmas.length) {
        setCurrentIndex(index);
      }
    },
    [stopAdvance, activeDilemmas.length],
  );

  // Keyboard shortcuts: 1-4, Left/Right arrows on Quiz, and Ctrl/Cmd+Z to undo.
  useEffect(() => {
    if (screen !== "quiz" && !lastAction) return;

    function handleKeyDown(event: KeyboardEvent) {
      // Ignore shortcuts inside open modal dialogs or form controls so theme
      // switching and native inputs never conflict with quiz navigation.
      if (document.querySelector("dialog[open]")) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && lastAction) {
        event.preventDefault();
        cancelLastSelection();
        return;
      }

      if (screen !== "quiz" || !currentDilemma) return;

      if (["1", "2", "3", "4"].includes(event.key)) {
        const idx = Number(event.key) - 1;
        const option = currentDilemma.options[idx];
        if (option) {
          selectOption(currentDilemma.id, option.id);
        }
      } else if (event.key === "ArrowRight") {
        goNext();
      } else if (event.key === "ArrowLeft") {
        goPrev();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [screen, currentDilemma, lastAction, selectOption, goNext, goPrev, cancelLastSelection]);

  return {
    screen,
    setScreen,
    quizMode,
    selectedAxes,
    selectedFullCount,
    currentIndex,
    activeDilemmas,
    currentDilemma,
    answers,
    report,
    isAdvancing,
    isAdvancePaused,
    advanceProgress,
    lastAction,
    toggleAxis,
    selectAllAxes,
    clearAxes,
    startQuiz,
    expandToAllAxes,
    resetQuiz,
    selectOption,
    cancelAdvance,
    pauseAdvance,
    resumeAdvance,
    stopAdvance,
    cancelLastSelection,
    dismissLastAction,
    goNext,
    goPrev,
    skipCurrent,
    jumpTo,
  };
}
