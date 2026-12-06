/**
 * Vite build configuration targeting modern browsers including Safari 15+,
 * enforcing LCEN production variables when `VITE_ENFORCE_LCEN="true"`,
 * rewriting canonical/OG URLs to absolute URLs when `VITE_SITE_URL` is set,
 * and injecting the canonical repository version from `../VERSION`.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Reads the canonical repository version from `../VERSION`, falling back to
 * `package.json` if the root file is unavailable.
 *
 * Returns:
 *   Canonical SemVer version string.
 */
function readAppVersion(): string {
  const versionFile = resolve(__dirname, "../VERSION");
  if (existsSync(versionFile)) {
    const content = readFileSync(versionFile, "utf-8").trim();
    if (content) return content;
  }
  const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf-8")) as {
    version?: string;
  };
  return pkg.version ?? "0.2.0-beta.1";
}

/**
 * Enforces mandatory LCEN legal disclosures on production release builds when
 * `VITE_ENFORCE_LCEN="true"` is set in CI or deployment environments.
 */
function lcenProductionGuardPlugin(): Plugin {
  return {
    name: "boussole-lcen-guard",
    buildStart() {
      if (process.env.VITE_ENFORCE_LCEN !== "true") return;
      const required = [
        "VITE_LEGAL_PUBLISHER",
        "VITE_LEGAL_DIRECTOR",
        "VITE_LEGAL_CONTACT",
      ];
      const missing = required.filter(
        (key) => !process.env[key] || process.env[key]!.trim().length === 0,
      );
      if (missing.length > 0) {
        throw new Error(
          `Production release blocked (VITE_ENFORCE_LCEN=true): missing required LCEN env vars: ${missing.join(", ")}`,
        );
      }
    },
  };
}

/**
 * Rewrites canonical, OpenGraph, and Twitter card meta URLs to absolute URLs
 * when `VITE_SITE_URL` is configured at build time.
 */
function absoluteSeoUrlsPlugin(): Plugin {
  return {
    name: "boussole-absolute-seo-urls",
    transformIndexHtml(html) {
      const siteUrl = (process.env.VITE_SITE_URL ?? "").trim().replace(/\/+$/, "");
      if (!siteUrl) return html;

      let output = html
        .replace(
          '<link rel="canonical" href="/" />',
          `<link rel="canonical" href="${siteUrl}/" />`,
        )
        .replace(
          '<meta property="og:image" content="/og-image.svg" />',
          `<meta property="og:url" content="${siteUrl}/" />\n    <meta property="og:image" content="${siteUrl}/og-image.svg" />`,
        )
        .replace(
          '<meta name="twitter:image" content="/og-image.svg" />',
          `<meta name="twitter:image" content="${siteUrl}/og-image.svg" />`,
        );
      return output;
    },
  };
}

export default defineConfig({
  plugins: [react(), lcenProductionGuardPlugin(), absoluteSeoUrlsPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion()),
  },
  build: {
    // Target Safari 15+ and modern evergreen browsers for wide French public compatibility.
    target: ["es2020", "safari15"],
  },
});
