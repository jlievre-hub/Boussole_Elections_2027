/**
 * Public methodology, LCEN legal notice, and RGPD/CNIL privacy charter screen (`/methodologie`).
 *
 * Documents the unbiased scoring formula, 2022–2027 parliamentary window,
 * strict source hierarchy, 24h right-of-reply procedure, LCEN publisher/host
 * disclosures, and browser-local privacy guarantees.
 */

import { AxisRibbon } from "../../components/ui/AxisRibbon";
import {
  buildIssueReportUrl,
  buildRightOfReplyUrl,
  isLegalConfigComplete,
  SITE_LEGAL,
  SITE_REPO_URL,
} from "../../config/site";
import type { CoreDataset } from "../../types/election";

interface MethodologyScreenProps {
  core: CoreDataset;
  appVersion: string;
}

/**
 * Renders the transparent civic methodology, legal notice, and privacy policy.
 */
export function MethodologyScreen({ core, appVersion }: MethodologyScreenProps) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1.4rem" }}>
      <div className="card">
        <AxisRibbon axes={core.axes} />
        <div className="card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <span className="pill pill-solid" style={{ width: "fit-content" }}>
            Transparence &amp; Neutralité · Données {core.version}
          </span>
          <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 800 }}>
            Méthodologie, sources et mentions légales
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
            Boussole Présidentielle 2027 est un outil civique open-source conçu pour comparer
            objectivement vos arbitrages concrets aux programmes officiels et aux votes réels de la
            période {core.periodAnalyzed}.
          </p>
        </div>
      </div>

      {/* Scoring Formula */}
      <article className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
          1. Algorithme de calcul sans biais
        </h2>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.88rem" }}>
          <li>
            <strong>Normalisation par distance maximale (anti-biais centriste) :</strong> sur
            chaque situation d&apos;axe principal <code>a</code>, si un candidat retient l&apos;option{" "}
            <code>c</code> de coordonnée <code>w_c</code> et que l&apos;écart maximal avec les
            autres options vaut <code>maxDist = max_v |w_v − w_c|</code>, la proximité avec
            l&apos;option <code>u</code> vaut{" "}
            <code>round(100 × (1 − |w_u − w_c| / maxDist))</code>. Chaque position obtient 100 % sur
            accord exact et 0 % sur l&apos;option la plus éloignée.
          </li>
          <li>
            <strong>Isolation stricte des 6 axes :</strong> votre position sur un axe (ainsi que
            celle d&apos;un candidat) est la moyenne des situations répondues appartenant
            exclusivement à cet axe. Si aucune situation n&apos;est répondue sur un axe, celui-ci
            affiche « Non évalué ».
          </li>
          <li>
            <strong>Pondération prioritaire (★ ×2) :</strong> les sujets marqués prioritaires
            comptent double au numérateur comme au dénominateur.
          </li>
          <li>
            <strong>Règle de couverture (&lt; 50 %) :</strong> les profils disposant de moins de
            50 % de situations comparables sur vos réponses sont classés séparément sous « Couverture
            insuffisante ».
          </li>
          <li>
            <strong>Zéro biais d&apos;ordre ou alphabétique :</strong> l&apos;ordre des réponses
            proposées est mélangé de façon déterministe par session, et les égalités exactes sont
            signalées « Ex æquo » avec départage aléatoire stable par session (jamais par ordre
            alphabétique).
          </li>
        </ul>
      </article>

      {/* Sources & Window */}
      <article className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
          2. Fenêtre {core.periodAnalyzed}, hiérarchie des sources et « Promesse vs Pratique »
        </h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
          Chaque position distingue factuellement les engagements annoncés (<strong>Promesses</strong>)
          et les actes constatés sur les cinq dernières années (<strong>Pratique {core.periodAnalyzed}</strong>).
        </p>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.88rem" }}>
          <li>
            <strong>Sources primaires prioritaires :</strong> programmes publiés, scrutins publics
            de l&apos;Assemblée nationale, du Sénat et du Parlement européen, textes déposés,
            déclarations sourcées et réponses officielles des équipes de campagne, archivés autant
            que possible sur la Wayback Machine.
          </li>
          <li>
            <strong>Qualification factuelle des écarts :</strong> les libellés sont strictement
            descriptifs — <em>Cohérent</em>, <em>Nuancé</em>, <em>Écart relevé</em> (lorsqu&apos;un
            vote ou acte public diverge de la promesse) et <em>Sans bilan parlementaire</em>{" "}
            (lorsqu&apos;aucun scrutin applicable n&apos;existe sur la période).
          </li>
          <li>
            <strong>Traçabilité :</strong> aucune note ni qualification d&apos;écart n&apos;est
            générée automatiquement sans validation humaine et citation vérifiable.
          </li>
        </ul>
      </article>

      {/* Right of Reply */}
      <article className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
          3. Signalement d&apos;erreur et droit de réponse (24 h)
        </h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
          Citoyens, journalistes et équipes de campagne peuvent signaler toute erreur factuelle ou
          transmettre un droit de réponse sourcé. En période électorale officielle, les droits de
          réponse sourcés sont traités et publiés sous 24 heures, et le corpus est gelé dans le
          respect de la réserve électorale (art. L.49 du Code électoral).
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
          <a
            href={buildIssueReportUrl({ datasetVersion: core.version })}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ textDecoration: "none" }}
          >
            ⚑ Signaler une erreur factuelle <span aria-hidden="true">↗</span>
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
          <a
            href={buildRightOfReplyUrl({ datasetVersion: core.version })}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ textDecoration: "none" }}
          >
            Droit de réponse équipe de campagne <span aria-hidden="true">↗</span>
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      </article>

      {/* RGPD / CNIL */}
      <article id="confidentialite" className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
          4. Confidentialité &amp; conformité RGPD / CNIL
        </h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
          Les opinions politiques constituent des données sensibles (art. 9 du RGPD). Par conception
          (<em>Privacy by Design</em>) :
        </p>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.4rem", fontSize: "0.88rem" }}>
          <li>
            <strong>Zéro transmission réseau :</strong> l&apos;application applique une politique
            stricte <code>connect-src &apos;none&apos;</code>. Aucun appel serveur, aucun cookie,
            aucun outil de mesure d&apos;audience ni traceur tiers n&apos;est chargé.
          </li>
          <li>
            <strong>Stockage éphémère :</strong> vos réponses et priorités ★ sont stockées
            uniquement dans le <code>sessionStorage</code> de votre onglet (effacées à la fermeture
            ou en un clic) et ne figurent jamais dans l&apos;URL ni dans les liens de signalement.
          </li>
          <li>
            <strong>Préférences d&apos;accessibilité :</strong> seuls vos réglages visuels (thème,
            mode sombre, taille du texte) sont conservés dans <code>localStorage</code>.
          </li>
        </ul>
      </article>

      {/* LCEN Mentions Légales */}
      <article id="mentions-legales" className="card card-padded" style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
            5. Mentions légales (LCEN)
          </h2>
          {!isLegalConfigComplete && (
            <span className="pill status-nuanced">
              ⚠ Configuration pré-production (variables VITE_LEGAL_* à renseigner)
            </span>
          )}
        </div>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.45rem", fontSize: "0.85rem" }}>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Éditeur : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              {SITE_LEGAL.publisherName}
            </dd>
          </div>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Directeur de publication : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              {SITE_LEGAL.publicationDirector}
            </dd>
          </div>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Contact éditorial : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              {SITE_LEGAL.contactEmail}
            </dd>
          </div>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Hébergeur : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              {SITE_LEGAL.hostName} — {SITE_LEGAL.hostAddress}
            </dd>
          </div>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Licences : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              Code source sous licence MIT · Données éditoriales sous licence CC BY-SA 4.0 ·{" "}
              <a href={SITE_REPO_URL} target="_blank" rel="noopener noreferrer" className="app-footer-link">
                Dépôt GitHub <span aria-hidden="true">↗</span>
                <span className="sr-only"> (nouvel onglet)</span>
              </a>
            </dd>
          </div>
          <div>
            <dt style={{ fontWeight: 700, display: "inline" }}>Versions : </dt>
            <dd style={{ margin: 0, display: "inline", color: "var(--text-muted)" }}>
              Application v{appVersion} · Données {core.version} (générées le {core.generatedAt})
            </dd>
          </div>
        </dl>
      </article>
    </section>
  );
}
