/**
 * Public site metadata, LCEN legal placeholders, and safe external URL builders.
 *
 * All values are statically configured at build time via `VITE_*` environment
 * variables so zero runtime network requests are ever required.
 */

const rawSiteUrl =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_SITE_URL
    ? String(import.meta.env.VITE_SITE_URL).trim().replace(/\/+$/, "")
    : "";

const envLegalPublisher =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_LEGAL_PUBLISHER
    ? String(import.meta.env.VITE_LEGAL_PUBLISHER).trim()
    : "";

const envLegalDirector =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_LEGAL_DIRECTOR
    ? String(import.meta.env.VITE_LEGAL_DIRECTOR).trim()
    : "";

const envLegalContact =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_LEGAL_CONTACT
    ? String(import.meta.env.VITE_LEGAL_CONTACT).trim()
    : "";

/** Canonical public origin when deployed (empty string defaults to relative paths). */
export const SITE_URL = rawSiteUrl;

/** Canonical GitHub source repository URL. */
export const SITE_REPO_URL = "https://github.com/jlievre-hub/Boussole_Elections_2027";

/** True only when all required LCEN legal environment variables are configured. */
export const isLegalConfigComplete = Boolean(
  envLegalPublisher && envLegalDirector && envLegalContact,
);

/** Configurable LCEN (art. 6 III) legal notice metadata with safe placeholders. */
export const SITE_LEGAL = {
  publisherName:
    envLegalPublisher ||
    "Projet open-source indépendant Boussole Présidentielle 2027 (éditeur à renseigner avant mise en production publique)",
  publicationDirector:
    envLegalDirector ||
    "Mainteneur du dépôt GitHub Boussole_Elections_2027",
  contactEmail:
    envLegalContact ||
    "contact via GitHub Issues (adresse dédiée à configurer via VITE_LEGAL_CONTACT)",
  hostName: "Cloudflare, Inc.",
  hostAddress: "101 Townsend St, San Francisco, CA 94107, États-Unis (Cloudflare Pages)",
  hostUrl: "https://www.cloudflare.com",
} as const;

export interface IssueReportParams {
  candidateId?: string;
  dilemmaId?: string;
  datasetVersion?: string;
}

/**
 * Returns a concise human-readable site label for exported share cards.
 *
 * Returns:
 *   Clean hostname extracted from `SITE_URL`, or a short project identifier
 *   when no public domain is configured yet.
 */
export function getShareSiteLabel(): string {
  if (SITE_URL) {
    try {
      return new URL(SITE_URL).host;
    } catch {
      return SITE_URL.replace(/^https?:\/\//, "");
    }
  }
  return "boussole-2027 · open-source";
}

/**
 * Builds a pre-filled GitHub issue URL for factual error reporting.
 *
 * Query keys (`candidateId`, `dilemmaId`, `datasetVersion`) match the field IDs
 * in `.github/ISSUE_TEMPLATE/data-error-report.yml`.
 *
 * Privacy guarantee: ONLY public dataset identifiers are ever serialized—never
 * user quiz answers, weights, or personal results.
 *
 * Args:
 *   params: Optional dataset identifiers for the disputed entry.
 *
 * Returns:
 *   An `https://` GitHub new-issue URL bound to `data-error-report.yml`.
 */
export function buildIssueReportUrl({
  candidateId,
  dilemmaId,
  datasetVersion,
}: IssueReportParams = {}): string {
  const params = new URLSearchParams();
  params.set("template", "data-error-report.yml");

  const titleParts = ["[Erreur factuelle]"];
  if (candidateId) titleParts.push(candidateId);
  if (dilemmaId) titleParts.push(`(${dilemmaId})`);
  params.set("title", titleParts.join(" "));

  if (candidateId) params.set("candidateId", candidateId);
  if (dilemmaId) params.set("dilemmaId", dilemmaId);
  if (datasetVersion) params.set("datasetVersion", datasetVersion);

  return `${SITE_REPO_URL}/issues/new?${params.toString()}`;
}

/**
 * Builds a pre-filled GitHub issue URL for campaign teams requesting a right of reply.
 *
 * Query keys align with `.github/ISSUE_TEMPLATE/right-of-reply.yml` (`candidateId`,
 * `candidateOrParty`, `dilemmaId`, `datasetVersion`).
 *
 * Args:
 *   params: Optional candidate, dilemma, and dataset version identifiers.
 *
 * Returns:
 *   An `https://` GitHub new-issue URL bound to `right-of-reply.yml`.
 */
export function buildRightOfReplyUrl({
  candidateId,
  dilemmaId,
  datasetVersion,
}: IssueReportParams = {}): string {
  const params = new URLSearchParams();
  params.set("template", "right-of-reply.yml");
  if (candidateId) {
    params.set("title", `[Droit de réponse] ${candidateId}`);
    params.set("candidateId", candidateId);
    params.set("candidateOrParty", candidateId);
  }
  if (dilemmaId) params.set("dilemmaId", dilemmaId);
  if (datasetVersion) params.set("datasetVersion", datasetVersion);
  return `${SITE_REPO_URL}/issues/new?${params.toString()}`;
}
