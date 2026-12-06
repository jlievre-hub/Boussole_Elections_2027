/**
 * Static UI, privacy, CSP, and zero-network security contract tests.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildIssueReportUrl, buildRightOfReplyUrl } from "../config/site";
import { DEFAULT_UI_PREFERENCES, THEMES } from "../styles/themes";

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB_DIR = join(SRC_DIR, "..");
const REPO_DIR = join(WEB_DIR, "..");

/**
 * Recursively collects source files under `web/src/` for static contract checks.
 */
function collectSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("UI, Privacy & Security Contract", () => {
  it("defaults to Pop Civique and exposes colorblind & high-contrast themes", () => {
    expect(DEFAULT_UI_PREFERENCES.theme).toBe("pop-civic");
    const ids = THEMES.map((t) => t.id);
    expect(ids).toContain("pop-civic");
    expect(ids).toContain("mint-lavender");
    expect(ids).toContain("tricolore-pop");
    expect(ids).toContain("colorblind");
    expect(ids).toContain("high-contrast");
  });

  it("declares all 5 theme selectors in tokens.css without any linear-gradient", () => {
    const tokensCss = readFileSync(join(SRC_DIR, "styles/tokens.css"), "utf-8");
    const globalCss = readFileSync(join(SRC_DIR, "styles/global.css"), "utf-8");

    for (const theme of THEMES) {
      expect(tokensCss).toContain(`data-theme="${theme.id}"`);
    }
    expect(tokensCss).not.toContain("linear-gradient");
    expect(globalCss).not.toContain("linear-gradient");
  });

  it("enforces zero network APIs and zero gradients across web/src", () => {
    const files = collectSourceFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(0);

    for (const filePath of files) {
      if (filePath.includes("__tests__")) continue;
      const content = readFileSync(filePath, "utf-8");
      expect(content, `linear-gradient found in ${filePath}`).not.toContain("linear-gradient");
      expect(content, `fetch() found in ${filePath}`).not.toMatch(/\bfetch\s*\(/);
      expect(content, `axios found in ${filePath}`).not.toContain("axios");
      expect(content, `XMLHttpRequest found in ${filePath}`).not.toContain("XMLHttpRequest");
      expect(content, `sendBeacon found in ${filePath}`).not.toContain("sendBeacon");
      expect(content, `WebSocket found in ${filePath}`).not.toContain("WebSocket");
      expect(content, `EventSource found in ${filePath}`).not.toContain("EventSource");
    }
  });

  it("enforces zero external scripts, fonts, or CDN links in web/index.html", () => {
    const indexHtml = readFileSync(join(WEB_DIR, "index.html"), "utf-8");
    expect(indexHtml).not.toMatch(/<script[^>]+src=["']https?:\/\//i);
    expect(indexHtml).not.toMatch(/<link[^>]+href=["']https?:\/\//i);
    expect(indexHtml).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/i);
    expect(indexHtml).not.toMatch(/cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/i);
    expect(indexHtml).toContain('<script src="/theme-init.js"></script>');
  });

  it("ships Cloudflare _headers with strict connect-src 'none' CSP", () => {
    const headersPath = join(WEB_DIR, "public/_headers");
    expect(existsSync(headersPath)).toBe(true);

    const headers = readFileSync(headersPath, "utf-8");
    expect(headers).toContain("connect-src 'none'");
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain("script-src 'self'");
    expect(headers).toContain("X-Content-Type-Options: nosniff");
    expect(headers).toContain("X-Frame-Options: DENY");
  });

  it("aligns buildIssueReportUrl and buildRightOfReplyUrl query keys with GitHub YAML template IDs and leaks zero answers", () => {
    const extractYamlFieldIds = (relPath: string): Set<string> => {
      const content = readFileSync(join(REPO_DIR, relPath), "utf-8");
      const ids = new Set<string>();
      for (const match of content.matchAll(/^\s*id:\s*([a-zA-Z0-9_-]+)\s*$/gm)) {
        ids.add(match[1]);
      }
      return ids;
    };

    const errorTemplateIds = extractYamlFieldIds(".github/ISSUE_TEMPLATE/data-error-report.yml");
    const replyTemplateIds = extractYamlFieldIds(".github/ISSUE_TEMPLATE/right-of-reply.yml");

    for (const id of ["candidateId", "dilemmaId", "datasetVersion"]) {
      expect(errorTemplateIds.has(id)).toBe(true);
      expect(replyTemplateIds.has(id)).toBe(true);
    }

    const issueUrl = new URL(
      buildIssueReportUrl({
        candidateId: "gauche-rupture",
        dilemmaId: "d4",
        datasetVersion: "2027.0-pilot.1",
      }),
    );
    expect(issueUrl.searchParams.get("template")).toBe("data-error-report.yml");
    expect(issueUrl.searchParams.get("candidateId")).toBe("gauche-rupture");
    expect(issueUrl.searchParams.get("dilemmaId")).toBe("d4");
    expect(issueUrl.searchParams.get("datasetVersion")).toBe("2027.0-pilot.1");
    expect(issueUrl.searchParams.has("answers")).toBe(false);
    expect(issueUrl.searchParams.has("weights")).toBe(false);
    expect(issueUrl.searchParams.has("userAxes")).toBe(false);

    const replyUrl = new URL(
      buildRightOfReplyUrl({
        candidateId: "central-ref",
        dilemmaId: "d7",
        datasetVersion: "2027.0-pilot.1",
      }),
    );
    expect(replyUrl.searchParams.get("template")).toBe("right-of-reply.yml");
    expect(replyUrl.searchParams.get("candidateId")).toBe("central-ref");
    expect(replyUrl.searchParams.get("dilemmaId")).toBe("d7");
    expect(replyUrl.searchParams.get("datasetVersion")).toBe("2027.0-pilot.1");
    expect(replyUrl.searchParams.has("answers")).toBe(false);
  });
});
