/**
 * Shared loading, empty-results, and recoverable error views.
 */

import { SolidButton } from "../../components/ui/SolidButton";

/**
 * Skeleton view displayed while validating or initializing local data.
 */
export function LoadingView({ label = "Validation du corpus local des situations et sources…" }: { label?: string }) {
  return (
    <section
      className="card card-padded"
      aria-busy="true"
      aria-label="Chargement de la base locale"
      style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
    >
      <div className="skeleton" style={{ height: "1.25rem", width: "40%" }} />
      <div className="skeleton" style={{ height: "2rem", width: "80%" }} />
      <div className="skeleton" style={{ height: "4.5rem", width: "100%" }} />
      <div className="skeleton" style={{ height: "4.5rem", width: "100%" }} />
      <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--text-muted)" }}>
        {label}
      </p>
    </section>
  );
}

interface EmptyResultsViewProps {
  onStartQuiz: () => void;
  onExploreCandidates?: () => void;
}

/**
 * Empty state displayed when the user reaches Results without answering any dilemma.
 */
export function EmptyResultsView({
  onStartQuiz,
  onExploreCandidates,
}: EmptyResultsViewProps) {
  return (
    <section
      className="card card-padded"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: "1rem",
        padding: "2.25rem 1.5rem",
      }}
    >
      <span className="pill status-no-record" style={{ fontSize: "0.9rem", padding: "0.4rem 0.9rem" }}>
        0 arbitrage renseigné
      </span>
      <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800 }}>
        Aucun choix enregistré pour le moment
      </h1>
      <p style={{ margin: 0, maxWidth: "30rem", fontSize: "0.9rem", color: "var(--text-muted)" }}>
        Vous n&apos;avez pas encore répondu aux situations. Répondez à au moins une situation pour
        calculer votre proximité factuelle, ou consultez directement les fiches candidats.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.6rem" }}>
        <SolidButton onClick={onStartQuiz}>Répondre à la première situation →</SolidButton>
        {onExploreCandidates && (
          <button type="button" className="btn-secondary" onClick={onExploreCandidates}>
            Explorer les candidats
          </button>
        )}
      </div>
    </section>
  );
}

interface ErrorViewProps {
  message: string;
  onRetry: () => void;
}

/**
 * Recoverable error view displayed if the static dataset fails structural validation.
 */
export function ErrorView({ message, onRetry }: ErrorViewProps) {
  return (
    <section
      role="alert"
      className="card card-padded"
      style={{
        borderColor: "var(--status-error)",
        display: "flex",
        flexDirection: "column",
        gap: "0.85rem",
      }}
    >
      <span className="pill status-gap">! Erreur de chargement local</span>
      <h1 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800 }}>
        Le corpus local n&apos;a pas pu être validé
      </h1>
      <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
        {message}
      </p>
      <div>
        <SolidButton colorVar="--status-error" onClick={onRetry}>
          Réessayer
        </SolidButton>
      </div>
    </section>
  );
}
