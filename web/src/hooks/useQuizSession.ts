/**
 * Headless quiz session hook managing category selection, sessionStorage
 * persistence, `★ ×2` weighting, deterministic per-session seed, keyboard
 * shortcuts, touch/reduced-motion aware auto-advance, and local scoring.
 *
 * Privacy guarantee: answers and weights live strictly in `sessionStorage`
 * (cleared automatically when the tab closes or on 1-click reset) and are never
 * placed in the URL or transmitted over the network.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeScoringReport, getShuffledOptions } from "../engine/scoring";
import type { MotionPreference } from "../styles/themes";
import type {
  AxisId,
  CoreDataset,
  Dilemma,
  DilemmaWeight,
  ScoringMatrix,
  ScoringReport,
} from "../types/election";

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

interface PersistedSessionState {
  answers: Record<string, string | null>;
  weights: Record<string, DilemmaWeight>;
  sessionSeed: number;
  selectedAxes: AxisId[];
  quizMode: QuizMode;
}

interface UseQuizSessionOptions {
  isQuizActive: boolean;
  reducedMotion: MotionPreference;
  onNavigate: (path: string) => void;
}

const SESSION_STORAGE_KEY = "boussole2027_session_v2";
const GAUGE_DURATION_MS = 1200;

/**
 * Generates an unbiased 32-bit random seed for per-session option shuffling and tie-breaking.
 */
function generateSessionSeed(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] || 2027;
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0 || 2027;
}

/**
 * Reads any active quiz session from `sessionStorage` safely.
 */
function readPersistedSession(allAxes: AxisId[]): PersistedSessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionState>;
    const axisSet = new Set<string>(allAxes);

    const validAxes = Array.isArray(parsed.selectedAxes)
      ? (parsed.selectedAxes.filter((id) => axisSet.has(id)) as AxisId[])
      : allAxes;

    const validMode: QuizMode = parsed.quizMode === "quick" ? "quick" : "full";
    const validSeed =
      typeof parsed.sessionSeed === "number" && Number.isFinite(parsed.sessionSeed)
        ? parsed.sessionSeed >>> 0
        : generateSessionSeed();

    const cleanAnswers: Record<string, string | null> = {};
    if (parsed.answers && typeof parsed.answers === "object") {
      for (const [k, v] of Object.entries(parsed.answers)) {
        if (typeof v === "string" || v === null) {
          cleanAnswers[k] = v;
        }
      }
    }

    const cleanWeights: Record<string, DilemmaWeight> = {};
    if (parsed.weights && typeof parsed.weights === "object") {
      for (const [k, v] of Object.entries(parsed.weights)) {
        if (v === 2) cleanWeights[k] = 2;
      }
    }

    return {
      answers: cleanAnswers,
      weights: cleanWeights,
      sessionSeed: validSeed,
      selectedAxes: validAxes,
      quizMode: validMode,
    };
  } catch {
    return null;
  }
}

/**
 * Detects whether auto-advance should be disabled due to touch input or reduced motion.
 */
function shouldDisableAutoAdvance(reducedMotion: MotionPreference): boolean {
  if (reducedMotion === "reduce") return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouchPrimary = window.matchMedia("(hover: none)").matches;
  return prefersReduced || isTouchPrimary;
}

/**
 * Selects either all situations belonging to `selectedAxes` ("full") or one
 * representative situation per selected axis ("quick").
 */
function selectActiveDilemmas(
  core: CoreDataset,
  mode: QuizMode,
  selectedAxes: AxisId[],
): Dilemma[] {
  const allowed = new Set<AxisId>(selectedAxes);
  const filtered = core.dilemmas.filter((d) => allowed.has(d.axisId));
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
 *
 * Args:
 *   prev: Currently selected axis IDs.
 *   axisId: Axis ID toggled by the user.
 *
 * Returns:
 *   Updated array of selected axis IDs.
 */
export function computeNextSelectedAxes(prev: AxisId[], axisId: AxisId): AxisId[] {
  return prev.includes(axisId)
    ? prev.filter((id) => id !== axisId)
    : [...prev, axisId];
}

/**
 * State hook driving quiz answers, `×2` weights, session persistence,
 * unbiased option ordering, safe keyboard shortcuts, and client-side scoring.
 */
export function useQuizSession(
  core: CoreDataset | null,
  matrix: ScoringMatrix | null,
  options: UseQuizSessionOptions,
) {
  const { isQuizActive, reducedMotion, onNavigate } = options;

  const allAxes = useMemo<AxisId[]>(
    () => (core ? core.axes.map((a) => a.id) : []),
    [core],
  );

  const initialPersisted = useMemo(() => readPersistedSession(allAxes), [allAxes]);

  const [quizMode, setQuizMode] = useState<QuizMode>(initialPersisted?.quizMode ?? "full");
  const [selectedAxes, setSelectedAxes] = useState<AxisId[]>(
    initialPersisted ? initialPersisted.selectedAxes : allAxes,
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | null>>(
    initialPersisted?.answers ?? {},
  );
  const [weights, setWeights] = useState<Record<string, DilemmaWeight>>(
    initialPersisted?.weights ?? {},
  );
  const [sessionSeed, setSessionSeed] = useState<number>(
    initialPersisted?.sessionSeed ?? generateSessionSeed,
  );
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isAdvancePaused, setIsAdvancePaused] = useState(false);
  const [isManualPaused, setIsManualPaused] = useState(false);
  const [advanceProgress, setAdvanceProgress] = useState(0);
  const [lastAction, setLastAction] = useState<LastSelectionAction | null>(null);

  const hasInitializedAxesRef = useRef(allAxes.length > 0);
  const rafRef = useRef<number | null>(null);
  const elapsedMsRef = useRef<number>(0);
  const lastTickMsRef = useRef<number | null>(null);
  const isManualPausedRef = useRef<boolean>(false);
  const isHoverPausedRef = useRef<boolean>(false);
  const isAdvancingRef = useRef<boolean>(false);
  const pendingAdvanceRef = useRef<PendingAdvance | null>(null);

  const stopAdvance = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    elapsedMsRef.current = 0;
    lastTickMsRef.current = null;
    isManualPausedRef.current = false;
    isHoverPausedRef.current = false;
    isAdvancingRef.current = false;
    pendingAdvanceRef.current = null;
    setIsAdvancing(false);
    setIsAdvancePaused(false);
    setIsManualPaused(false);
    setAdvanceProgress(0);
  }, []);

  const tick = useCallback(
    (now: number) => {
      if (
        !isAdvancingRef.current ||
        !pendingAdvanceRef.current ||
        isManualPausedRef.current ||
        isHoverPausedRef.current
      ) {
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
          onNavigate("/resultats");
        }
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [stopAdvance, onNavigate],
  );

  // Sync effective pause state from independent manual & hover pause flags.
  const syncPauseState = useCallback(() => {
    const paused = isManualPausedRef.current || isHoverPausedRef.current;
    setIsAdvancePaused(paused);
    setIsManualPaused(isManualPausedRef.current);
    if (paused) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTickMsRef.current = null;
    } else if (isAdvancingRef.current && pendingAdvanceRef.current && rafRef.current === null) {
      lastTickMsRef.current = null;
      rafRef.current = window.requestAnimationFrame(tick);
    }
  }, [tick]);

  const pauseAdvance = useCallback(() => {
    if (!isAdvancingRef.current) return;
    isHoverPausedRef.current = true;
    syncPauseState();
  }, [syncPauseState]);

  const resumeAdvance = useCallback(() => {
    if (!isAdvancingRef.current) return;
    isHoverPausedRef.current = false;
    syncPauseState();
  }, [syncPauseState]);

  const toggleManualPause = useCallback(() => {
    if (!isAdvancingRef.current) return;
    isManualPausedRef.current = !isManualPausedRef.current;
    syncPauseState();
  }, [syncPauseState]);

  const dismissLastAction = useCallback(() => {
    stopAdvance();
    setLastAction(null);
  }, [stopAdvance]);

  // Clear pending advance and undo context whenever leaving the quiz route.
  useEffect(() => {
    if (!isQuizActive) {
      stopAdvance();
      setLastAction(null);
    }
  }, [isQuizActive, stopAdvance]);

  // Cancel any scheduled animation frame on unmount.
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  // Initialize selectedAxes once if core arrives lazily.
  useEffect(() => {
    if (!hasInitializedAxesRef.current && allAxes.length > 0) {
      hasInitializedAxesRef.current = true;
      setSelectedAxes(allAxes);
    }
  }, [allAxes]);

  // Persist answers, weights, seed, axes, and mode in sessionStorage.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const payload: PersistedSessionState = {
        answers,
        weights,
        sessionSeed,
        selectedAxes,
        quizMode,
      };
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private browsing errors gracefully.
    }
  }, [answers, weights, sessionSeed, selectedAxes, quizMode]);

  const activeDilemmas = useMemo(() => {
    if (!core) return [];
    return selectActiveDilemmas(core, quizMode, selectedAxes);
  }, [core, quizMode, selectedAxes]);

  const selectedFullCount = useMemo(() => {
    if (!core) return 0;
    const allowed = new Set<AxisId>(selectedAxes);
    return core.dilemmas.filter((d) => allowed.has(d.axisId)).length;
  }, [core, selectedAxes]);

  const currentDilemma = activeDilemmas[currentIndex] ?? null;

  const currentShuffledOptions = useMemo(() => {
    if (!currentDilemma) return [];
    return getShuffledOptions(currentDilemma, sessionSeed);
  }, [currentDilemma, sessionSeed]);

  const report: ScoringReport | null = useMemo(() => {
    if (!core || !matrix) return null;
    return computeScoringReport(core, matrix, answers, {
      scopedDilemmas: activeDilemmas,
      weights,
      sessionSeed,
    });
  }, [core, matrix, answers, activeDilemmas, weights, sessionSeed]);

  const totalAnsweredCount = useMemo(() => {
    return Object.values(answers).filter((v) => typeof v === "string" && v.length > 0).length;
  }, [answers]);

  // Warn user before accidentally closing or leaving the tab with answers in progress.
  useEffect(() => {
    if (typeof window === "undefined" || totalAnsweredCount === 0) return;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [totalAnsweredCount]);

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

  const toggleWeight = useCallback((dilemmaId: string) => {
    setWeights((prev) => {
      const next = { ...prev };
      if (next[dilemmaId] === 2) {
        delete next[dilemmaId];
      } else {
        next[dilemmaId] = 2;
      }
      return next;
    });
  }, []);

  const startQuiz = useCallback(
    (mode: QuizMode = "full") => {
      if (selectedAxes.length === 0) return;
      dismissLastAction();
      setQuizMode(mode);
      setCurrentIndex(0);
      onNavigate("/quiz");
    },
    [selectedAxes.length, dismissLastAction, onNavigate],
  );

  const resumeQuiz = useCallback(() => {
    if (activeDilemmas.length === 0) return;
    dismissLastAction();
    const firstUnanswered = activeDilemmas.findIndex((d) => !answers[d.id]);
    setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
    onNavigate("/quiz");
  }, [activeDilemmas, answers, dismissLastAction, onNavigate]);

  const expandToAllAxes = useCallback(() => {
    if (!core) return;
    dismissLastAction();
    setSelectedAxes(allAxes);
    setQuizMode("full");
    const firstUnanswered = core.dilemmas.findIndex((d) => !answers[d.id]);
    setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
    onNavigate("/quiz");
  }, [core, allAxes, answers, dismissLastAction, onNavigate]);

  const resetQuiz = useCallback(() => {
    dismissLastAction();
    setAnswers({});
    setWeights({});
    setSelectedAxes(allAxes);
    setQuizMode("full");
    setSessionSeed(generateSessionSeed());
    setCurrentIndex(0);
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors.
    }
    onNavigate("/");
  }, [allAxes, dismissLastAction, onNavigate]);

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

      // Disable auto-advance on touch devices or when reduced motion is requested.
      if (shouldDisableAutoAdvance(reducedMotion)) {
        stopAdvance();
        return;
      }

      elapsedMsRef.current = 0;
      lastTickMsRef.current = null;
      isManualPausedRef.current = false;
      isHoverPausedRef.current = false;
      isAdvancingRef.current = true;
      pendingAdvanceRef.current = {
        dilemmaId,
        previousOptionId,
        capturedIndex,
        totalCount,
      };
      setIsAdvancing(true);
      setIsAdvancePaused(false);
      setIsManualPaused(false);
      setAdvanceProgress(0);
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [currentIndex, activeDilemmas, currentDilemma, answers, reducedMotion, stopAdvance, tick],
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
    setCurrentIndex(lastAction.dilemmaIndex);
    setLastAction(null);
  }, [lastAction, stopAdvance]);

  const goNext = useCallback(() => {
    stopAdvance();
    if (currentIndex < activeDilemmas.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      onNavigate("/resultats");
    }
  }, [stopAdvance, currentIndex, activeDilemmas.length, onNavigate]);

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
      onNavigate("/resultats");
    }
  }, [stopAdvance, currentDilemma, currentIndex, activeDilemmas.length, onNavigate]);

  const jumpTo = useCallback(
    (index: number) => {
      stopAdvance();
      if (index >= 0 && index < activeDilemmas.length) {
        setCurrentIndex(index);
      }
    },
    [stopAdvance, activeDilemmas.length],
  );

  // Safe keyboard shortcuts: 1..N adapted to options.length, Cmd/Ctrl+Z undo,
  // ignoring modifier chords and respecting native radiogroup arrow navigation.
  useEffect(() => {
    if (!isQuizActive || !currentDilemma) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "z" && lastAction) {
        event.preventDefault();
        cancelLastSelection();
        return;
      }

      // Never hijack browser/OS shortcuts with meta/ctrl/alt modifiers.
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const num = Number(event.key);
      if (
        Number.isInteger(num) &&
        num >= 1 &&
        num <= currentShuffledOptions.length
      ) {
        const option = currentShuffledOptions[num - 1];
        if (option) {
          selectOption(currentDilemma!.id, option.id);
        }
        return;
      }

      // Preserve WAI-ARIA radiogroup arrow-key semantics when focus is inside choices.
      if (target?.closest('[role="radiogroup"]')) return;

      if (event.key === "ArrowRight") {
        goNext();
      } else if (event.key === "ArrowLeft") {
        goPrev();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isQuizActive,
    currentDilemma,
    currentShuffledOptions,
    lastAction,
    selectOption,
    goNext,
    goPrev,
    cancelLastSelection,
  ]);

  return {
    quizMode,
    selectedAxes,
    selectedFullCount,
    currentIndex,
    activeDilemmas,
    currentDilemma,
    currentShuffledOptions,
    answers,
    weights,
    sessionSeed,
    totalAnsweredCount,
    report,
    isAdvancing,
    isAdvancePaused,
    isManualPaused,
    advanceProgress,
    lastAction,
    toggleAxis,
    selectAllAxes,
    clearAxes,
    toggleWeight,
    startQuiz,
    resumeQuiz,
    expandToAllAxes,
    resetQuiz,
    selectOption,
    cancelAdvance,
    pauseAdvance,
    resumeAdvance,
    toggleManualPause,
    stopAdvance,
    cancelLastSelection,
    dismissLastAction,
    goNext,
    goPrev,
    skipCurrent,
    jumpTo,
  };
}
