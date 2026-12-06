/**
 * Top-level React error boundary protecting users from blank-screen crashes
 * during unexpected runtime or chunk rendering errors.
 *
 * Automatically resets when `resetKey` (e.g. active route pathname) changes so
 * navigating away clears prior crash state cleanly.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Catches unexpected rendering errors inside route views and offers a clean
 * local recovery action without transmitting any diagnostic data over the network.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || "Erreur interne d'affichage.",
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: "" });
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally kept strictly local (no remote error reporting).
  }

  private handleRecover = () => {
    this.setState({ hasError: false, errorMessage: "" });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="card card-padded"
          style={{
            borderColor: "var(--status-error)",
            display: "flex",
            flexDirection: "column",
            gap: "0.9rem",
          }}
        >
          <span className="pill status-gap">! Incident d&apos;affichage local</span>
          <h1 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800 }}>
            Une erreur inattendue est survenue
          </h1>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
            L&apos;affichage de cette page a été interrompu localement dans votre navigateur.
            Aucune donnée n&apos;a été envoyée. Vous pouvez revenir à l&apos;accueil ou recharger la
            page.
          </p>
          {this.state.errorMessage && (
            <details style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Détails techniques</summary>
              <p style={{ margin: "0.4rem 0 0", fontFamily: "var(--font-mono)", fontSize: "0.76rem" }}>
                {this.state.errorMessage}
              </p>
            </details>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <button type="button" className="btn-solid" onClick={this.handleRecover}>
              Revenir à l&apos;accueil
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => window.location.reload()}
            >
              Recharger la page
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
