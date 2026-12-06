/**
 * Minimal zero-dependency History API client-side router.
 *
 * Supports clean shareable URLs for public editorial views (`/candidats`,
 * `/candidats/:slug`, `/comparer/:a/:b`, `/programmes/:axe`, `/methodologie`)
 * while strictly keeping quiz answers and user weights out of the URL.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AxisId } from "../types/election";

const VALID_AXIS_IDS = new Set<string>([
  "services",
  "ecologie",
  "fiscalite",
  "economie",
  "europe",
  "institutions",
]);

export type AppRoute =
  | { name: "home" }
  | { name: "quiz" }
  | { name: "results" }
  | { name: "candidates" }
  | { name: "candidate-detail"; slug: string }
  | { name: "compare"; slugA: string; slugB: string }
  | { name: "theme-explorer"; axisId: AxisId }
  | { name: "methodology" };

/**
 * Parses a browser pathname into a strongly typed `AppRoute`.
 *
 * Args:
 *   pathname: Current `window.location.pathname`.
 *
 * Returns:
 *   Parsed `AppRoute`, defaulting safely to `{ name: "home" }` on unknown paths.
 */
export function parseRoutePath(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/") return { name: "home" };
  if (normalized === "/quiz") return { name: "quiz" };
  if (normalized === "/resultats") return { name: "results" };
  if (normalized === "/candidats") return { name: "candidates" };
  if (normalized === "/methodologie") return { name: "methodology" };
  if (normalized === "/programmes") {
    return { name: "theme-explorer", axisId: "services" };
  }

  const candMatch = normalized.match(/^\/candidats\/([^/]+)$/);
  if (candMatch) {
    return { name: "candidate-detail", slug: decodeURIComponent(candMatch[1]) };
  }

  const compareMatch = normalized.match(/^\/comparer\/([^/]+)\/([^/]+)$/);
  if (compareMatch) {
    return {
      name: "compare",
      slugA: decodeURIComponent(compareMatch[1]),
      slugB: decodeURIComponent(compareMatch[2]),
    };
  }

  const themeMatch = normalized.match(/^\/programmes\/([^/]+)$/);
  if (themeMatch) {
    const rawAxis = decodeURIComponent(themeMatch[1]);
    const axisId: AxisId = VALID_AXIS_IDS.has(rawAxis) ? (rawAxis as AxisId) : "services";
    return { name: "theme-explorer", axisId };
  }

  return { name: "home" };
}

/**
 * Returns a descriptive French page title for the active route (RGAA 8.6).
 */
function getRouteTitle(route: AppRoute): string {
  switch (route.name) {
    case "home":
      return "Boussole Présidentielle 2027";
    case "quiz":
      return "Questionnaire · Boussole Présidentielle 2027";
    case "results":
      return "Vos résultats · Boussole Présidentielle 2027";
    case "candidates":
      return "Candidats & Partis · Boussole Présidentielle 2027";
    case "candidate-detail":
      return `Fiche candidat (${route.slug}) · Boussole Présidentielle 2027`;
    case "compare":
      return `Comparateur (${route.slugA} vs ${route.slugB}) · Boussole Présidentielle 2027`;
    case "theme-explorer":
      return `Programmes par thème · Boussole Présidentielle 2027`;
    case "methodology":
      return "Méthodologie & Mentions légales · Boussole Présidentielle 2027";
  }
}

/**
 * Manages History API navigation, popstate synchronization, document title
 * updates, scroll restoration, and accessible focus handoff to `#main-content h1`.
 */
export function useRouter() {
  const [locationKey, setLocationKey] = useState<{ pathname: string; hash: string }>(() =>
    typeof window !== "undefined"
      ? { pathname: window.location.pathname, hash: window.location.hash }
      : { pathname: "/", hash: "" },
  );

  useEffect(() => {
    function handlePopState() {
      setLocationKey({
        pathname: window.location.pathname,
        hash: window.location.hash,
      });
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const route = useMemo(() => parseRoutePath(locationKey.pathname), [locationKey.pathname]);

  // Keep document.title synchronized with the active route for screen readers & history.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = getRouteTitle(route);
  }, [route]);

  const navigate = useCallback((to: string) => {
    if (typeof window === "undefined") return;
    const [pathPart, hashPart] = to.split("#");
    const nextPathname = pathPart || "/";
    const nextHash = hashPart ? `#${hashPart}` : "";
    const nextUrl = `${nextPathname}${nextHash}`;

    if (window.location.pathname !== nextPathname || window.location.hash !== nextHash) {
      window.history.pushState(null, "", nextUrl);
    }
    setLocationKey({ pathname: nextPathname, hash: nextHash });
  }, []);

  // Scroll to top (or anchor hash) and move focus to main heading after route render.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const rafId = window.requestAnimationFrame(() => {
      if (locationKey.hash) {
        const targetId = locationKey.hash.slice(1);
        const anchorEl = document.getElementById(targetId);
        if (anchorEl) {
          anchorEl.scrollIntoView({ behavior: "auto" });
          anchorEl.setAttribute("tabindex", "-1");
          anchorEl.focus({ preventScroll: true });
          return;
        }
      }

      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      const heading = document.querySelector<HTMLElement>("#main-content h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [locationKey.pathname, locationKey.hash]);

  return {
    route,
    pathname: locationKey.pathname,
    navigate,
  };
}
