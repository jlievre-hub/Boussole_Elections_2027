/**
 * Root application shell connecting the skip-link, persistent navigation header,
 * History API client-side router, React ErrorBoundary, 3-tier static split
 * dataset loader, quiz session hook, and accessible footer.
 */

import { useCallback, useMemo, useState } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AccessibilityMenu } from "./components/ui/AccessibilityMenu";
import { buildIssueReportUrl, SITE_REPO_URL } from "./config/site";
import { loadCoreDataset, loadScoringMatrix } from "./data/loadDataset";
import { CandidateDetailScreen } from "./features/candidates/CandidateDetailScreen";
import { CandidatesScreen } from "./features/candidates/CandidatesScreen";
import { CompareScreen } from "./features/compare/CompareScreen";
import { HomeScreen } from "./features/home/HomeScreen";
import { MethodologyScreen } from "./features/methodology/MethodologyScreen";
import { ThemeExplorerScreen } from "./features/programs/ThemeExplorerScreen";
import { QuizScreen } from "./features/quiz/QuizScreen";
import { ResultsScreen } from "./features/results/ResultsScreen";
import { ErrorView } from "./features/states/StateViews";
import { useQuizSession } from "./hooks/useQuizSession";
import { useRouter } from "./hooks/useRouter";
import { useThemePreferences } from "./hooks/useThemePreferences";
import type { Axis, AxisId } from "./types/election";

/**
 * Root component orchestrating all routes and local state without network calls.
 */
export function App() {
  const [reloadNonce, setReloadNonce] = useState(0);
  const { preferences, updatePreference, resetPreferences } = useThemePreferences();
  const { route, pathname, navigate } = useRouter();

  const dataBundle = useMemo(() => {
    void reloadNonce;
    const coreRes = loadCoreDataset();
    if (!coreRes.ok) {
      return { ok: false as const, error: coreRes.error };
    }
    const matrixRes = loadScoringMatrix(coreRes.data);
    if (!matrixRes.ok) {
      return { ok: false as const, error: matrixRes.error };
    }
    return { ok: true as const, core: coreRes.data, matrix: matrixRes.data };
  }, [reloadNonce]);

  const core = dataBundle.ok ? dataBundle.core : null;
  const matrix = dataBundle.ok ? dataBundle.matrix : null;

  const session = useQuizSession(core, matrix, {
    isQuizActive: route.name === "quiz",
    reducedMotion: preferences.reducedMotion,
    onNavigate: navigate,
  });

  // Fall back safely when running in test environments without Vite's define plugin.
  const appVersion = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.2.0-beta.1";

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const axisById = useMemo<Map<AxisId, Axis>>(() => {
    if (!core) return new Map<AxisId, Axis>();
    return new Map(core.axes.map((a) => [a.id, a]));
  }, [core]);

  const handleNavClick = useCallback(
    (path: string) => {
      session.stopAdvance();
      navigate(path);
    },
    [session, navigate],
  );

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Aller au contenu principal
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-left">
            <button
              type="button"
              className="brand-btn"
              onClick={() => handleNavClick("/")}
              aria-label="Retour à l'accueil Boussole 2027"
            >
              <span className="brand-dot" aria-hidden="true" />
              <span>Boussole 2027</span>
            </button>

            <nav className="topbar-nav" aria-label="Navigation principale">
              <a
                href="/"
                className="nav-link"
                aria-current={route.name === "home" || route.name === "quiz" ? "page" : undefined}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNavClick("/");
                  }
                }}
              >
                Boussole
              </a>
              <a
                href="/candidats"
                className="nav-link"
                aria-current={
                  route.name === "candidates" || route.name === "candidate-detail"
                    ? "page"
                    : undefined
                }
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNavClick("/candidats");
                  }
                }}
              >
                Candidats
              </a>
              <a
                href="/programmes/services"
                className="nav-link"
                aria-current={route.name === "theme-explorer" ? "page" : undefined}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNavClick("/programmes/services");
                  }
                }}
              >
                Programmes
              </a>
              <a
                href="/methodologie"
                className="nav-link"
                aria-current={route.name === "methodology" ? "page" : undefined}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleNavClick("/methodologie");
                  }
                }}
              >
                Méthodologie
              </a>
            </nav>
          </div>

          <div className="topbar-actions">
            {route.name === "quiz" && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => handleNavClick("/resultats")}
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

      <main id="main-content" className="main-container" tabIndex={-1}>
        <ErrorBoundary resetKey={pathname} onReset={() => handleNavClick("/")}>
          {!dataBundle.ok ? (
            <ErrorView message={dataBundle.error} onRetry={handleRetry} />
          ) : route.name === "home" ? (
            <HomeScreen
              core={dataBundle.core}
              selectedAxes={session.selectedAxes}
              selectedFullCount={session.selectedFullCount}
              totalAnsweredCount={session.totalAnsweredCount}
              onToggleAxis={session.toggleAxis}
              onSelectAllAxes={session.selectAllAxes}
              onClearAxes={session.clearAxes}
              onStartQuiz={session.startQuiz}
              onResumeQuiz={session.resumeQuiz}
              onResetSession={session.resetQuiz}
              onNavigate={handleNavClick}
            />
          ) : route.name === "quiz" && session.currentDilemma ? (
            <QuizScreen
              dilemma={session.currentDilemma}
              shuffledOptions={session.currentShuffledOptions}
              axis={axisById.get(session.currentDilemma.axisId) ?? dataBundle.core.axes[0]}
              allAxes={dataBundle.core.axes}
              activeDilemmas={session.activeDilemmas}
              answers={session.answers}
              weights={session.weights}
              currentIndex={session.currentIndex}
              totalCount={session.activeDilemmas.length}
              selectedOptionId={session.answers[session.currentDilemma.id] ?? null}
              isDoubleWeight={session.weights[session.currentDilemma.id] === 2}
              isAdvancing={session.isAdvancing}
              isAdvancePaused={session.isAdvancePaused}
              isManualPaused={session.isManualPaused}
              advanceProgress={session.advanceProgress}
              onSelectOption={session.selectOption}
              onToggleWeight={session.toggleWeight}
              onCancelAdvance={session.cancelAdvance}
              onPauseAdvance={session.pauseAdvance}
              onResumeAdvance={session.resumeAdvance}
              onToggleManualPause={session.toggleManualPause}
              onPrev={session.goPrev}
              onSkip={session.skipCurrent}
              onNext={session.goNext}
              onJumpTo={session.jumpTo}
            />
          ) : route.name === "results" && session.report ? (
            <ResultsScreen
              core={dataBundle.core}
              report={session.report}
              answers={session.answers}
              weights={session.weights}
              selectedAxes={session.selectedAxes}
              activeDilemmas={session.activeDilemmas}
              themeId={preferences.theme}
              onRetake={() => session.startQuiz(session.quizMode)}
              onExpandToAllAxes={session.expandToAllAxes}
              onResetAll={session.resetQuiz}
              onNavigate={handleNavClick}
            />
          ) : route.name === "candidates" ? (
            <CandidatesScreen core={dataBundle.core} onNavigate={handleNavClick} />
          ) : route.name === "candidate-detail" ? (
            <CandidateDetailScreen
              core={dataBundle.core}
              slug={route.slug}
              userAxes={session.report?.userAxes}
              hasUserAnswers={session.totalAnsweredCount > 0}
              onNavigate={handleNavClick}
            />
          ) : route.name === "compare" ? (
            <CompareScreen
              core={dataBundle.core}
              slugA={route.slugA}
              slugB={route.slugB}
              answers={session.answers}
              weights={session.weights}
              onNavigate={handleNavClick}
            />
          ) : route.name === "theme-explorer" ? (
            <ThemeExplorerScreen
              core={dataBundle.core}
              matrix={dataBundle.matrix}
              axisId={route.axisId}
              onNavigate={handleNavClick}
            />
          ) : route.name === "methodology" ? (
            <MethodologyScreen core={dataBundle.core} appVersion={appVersion} />
          ) : (
            <HomeScreen
              core={dataBundle.core}
              selectedAxes={session.selectedAxes}
              selectedFullCount={session.selectedFullCount}
              totalAnsweredCount={session.totalAnsweredCount}
              onToggleAxis={session.toggleAxis}
              onSelectAllAxes={session.selectAllAxes}
              onClearAxes={session.clearAxes}
              onStartQuiz={session.startQuiz}
              onResumeQuiz={session.resumeQuiz}
              onResetSession={session.resetQuiz}
              onNavigate={handleNavClick}
            />
          )}
        </ErrorBoundary>
      </main>

      <footer className="app-footer" aria-label="À propos de l'application">
        <div className="app-footer-inner">
          <div className="app-footer-about">
            <span className="app-footer-version" aria-label={`Version application ${appVersion}`}>
              App v{appVersion}
            </span>
            {core && (
              <span>
                Données {core.version} (màj {core.generatedAt}) · Période analysée :{" "}
                {core.periodAnalyzed}
              </span>
            )}
          </div>

          <nav className="app-footer-links" aria-label="Liens légaux et transparence">
            <button
              type="button"
              className="app-footer-link-btn"
              onClick={() => handleNavClick("/methodologie")}
            >
              Méthodologie
            </button>
            <button
              type="button"
              className="app-footer-link-btn"
              onClick={() => handleNavClick("/methodologie#mentions-legales")}
            >
              Mentions légales
            </button>
            <button
              type="button"
              className="app-footer-link-btn"
              onClick={() => handleNavClick("/methodologie#confidentialite")}
            >
              Confidentialité
            </button>
            <a
              className="app-footer-link"
              href={buildIssueReportUrl({ datasetVersion: core?.version })}
              target="_blank"
              rel="noopener noreferrer"
            >
              Signaler une erreur<span className="sr-only"> (nouvel onglet)</span>
            </a>
            <a
              className="app-footer-link"
              href={SITE_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub<span className="sr-only"> (nouvel onglet)</span>
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default App;
