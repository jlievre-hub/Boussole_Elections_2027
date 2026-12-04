import { useCallback, useMemo, useState } from "react";
import { AccessibilityMenu } from "./components/ui/AccessibilityMenu";
import { loadBundledDataset } from "./data/loadDataset";
import { HomeScreen } from "./features/home/HomeScreen";
import { QuizScreen } from "./features/quiz/QuizScreen";
import { ResultsScreen } from "./features/results/ResultsScreen";
import { ErrorView } from "./features/states/StateViews";
import { useQuizSession } from "./hooks/useQuizSession";
import { useThemePreferences } from "./hooks/useThemePreferences";

/**
 * Root application shell connecting the persistent top navigation, accessibility
 * theme menu, segmented quiz progress strip, and Direction C screens.
 */
export function App() {
  const [reloadNonce, setReloadNonce] = useState(0);
  const { preferences, updatePreference, resetPreferences } = useThemePreferences();

  const loadResult = useMemo(() => {
    // Force re-validation when the user triggers retry from ErrorView.
    void reloadNonce;
    return loadBundledDataset();
  }, [reloadNonce]);

  const dataset = loadResult.ok ? loadResult.data : null;
  const session = useQuizSession(dataset);
  // Fall back safely when running in test environments without Vite's define plugin.
  const appVersion = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.1.0";

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const axisById = useMemo(() => {
    if (!dataset) return new Map();
    return new Map(dataset.axes.map((a) => [a.id, a]));
  }, [dataset]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              session.stopAdvance();
              session.setScreen("home");
            }}
            aria-label="Retour à l'accueil Boussole 2027"
          >
            <span className="brand-dot" aria-hidden="true" />
            <span>Boussole 2027</span>
          </button>

          <div className="topbar-actions">
            {session.screen === "quiz" && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => session.setScreen("results")}
              >
                Voir résultats
              </button>
            )}
            <AccessibilityMenu
              preferences={preferences}
              onUpdate={updatePreference}
              onReset={resetPreferences}
            />
          </div>
        </div>
      </header>

      {dataset && session.screen === "quiz" && session.activeDilemmas.length > 0 && (
        <nav className="quiz-progress-bar" aria-label="Progression par situation">
          <div
            className="quiz-progress-segments"
            style={{
              gridTemplateColumns: `repeat(${session.activeDilemmas.length}, minmax(0, 1fr))`,
            }}
          >
            {session.activeDilemmas.map((item, idx) => {
              const ax = axisById.get(item.axisId);
              const isReached = idx <= session.currentIndex;
              const isAnswered = Boolean(session.answers[item.id]);
              const bg = isReached
                ? `var(${ax?.colorVar ?? "--brand"})`
                : isAnswered
                  ? `color-mix(in srgb, var(${ax?.colorVar ?? "--brand"}) 45%, var(--surface-subtle))`
                  : "var(--surface-subtle)";

              return (
                <button
                  key={item.id}
                  type="button"
                  className="quiz-segment"
                  style={{ backgroundColor: bg }}
                  title={`Situation ${idx + 1} : ${item.title}`}
                  aria-label={`Aller à la situation ${idx + 1} : ${item.title}`}
                  aria-current={idx === session.currentIndex ? "step" : undefined}
                  onClick={() => session.jumpTo(idx)}
                />
              );
            })}
          </div>
        </nav>
      )}

      <main className="main-container">
        {!loadResult.ok ? (
          <ErrorView message={loadResult.error} onRetry={handleRetry} />
        ) : session.screen === "home" ? (
          <HomeScreen
            dataset={loadResult.data}
            selectedAxes={session.selectedAxes}
            selectedFullCount={session.selectedFullCount}
            onToggleAxis={session.toggleAxis}
            onSelectAllAxes={session.selectAllAxes}
            onClearAxes={session.clearAxes}
            onStartQuiz={session.startQuiz}
          />
        ) : session.screen === "quiz" && session.currentDilemma ? (
          <QuizScreen
            dilemma={session.currentDilemma}
            axis={axisById.get(session.currentDilemma.axisId) ?? loadResult.data.axes[0]}
            currentIndex={session.currentIndex}
            totalCount={session.activeDilemmas.length}
            selectedOptionId={session.answers[session.currentDilemma.id] ?? null}
            isAdvancing={session.isAdvancing}
            isAdvancePaused={session.isAdvancePaused}
            advanceProgress={session.advanceProgress}
            onSelectOption={session.selectOption}
            onCancelAdvance={session.cancelAdvance}
            onPauseAdvance={session.pauseAdvance}
            onResumeAdvance={session.resumeAdvance}
            onPrev={session.goPrev}
            onSkip={session.skipCurrent}
            onNext={session.goNext}
          />
        ) : session.report ? (
          <ResultsScreen
            dataset={loadResult.data}
            report={session.report}
            answers={session.answers}
            selectedAxes={session.selectedAxes}
            activeDilemmas={session.activeDilemmas}
            themeId={preferences.theme}
            onRetake={() => session.startQuiz(session.quizMode)}
            onExpandToAllAxes={session.expandToAllAxes}
            onResetAll={session.resetQuiz}
          />
        ) : null}
      </main>

      <footer className="app-footer" aria-label="À propos de l'application">
        <div className="app-footer-inner">
          <div className="app-footer-about">
            <span>Boussole Présidentielle 2027</span>
            <span className="app-footer-version" aria-label={`Version ${appVersion}`}>
              v{appVersion}
            </span>
            <span>À propos : 100 % local, zéro traceur · Données pilotes pré-campagne</span>
          </div>
          <a
            className="app-footer-link"
            href="https://github.com/jlievre-hub/Boussole_Elections_2027"
            target="_blank"
            rel="noopener noreferrer"
          >
            Code source (GitHub)
          </a>
        </div>
      </footer>
    </div>
  );
}
export default App;
