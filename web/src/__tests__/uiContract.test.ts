import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_UI_PREFERENCES, THEMES } from "../styles/themes";

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Recursively collects source files under `src/` for static contract checks.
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

describe("UI & Privacy Contract", () => {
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

  it("enforces zero network requests and zero gradients across web/src", () => {
    const files = collectSourceFiles(SRC_DIR);
    for (const filePath of files) {
      if (filePath.includes("__tests__")) continue;
      const content = readFileSync(filePath, "utf-8");
      expect(content).not.toContain("linear-gradient");
      expect(content).not.toMatch(/\bfetch\s*\(/);
      expect(content).not.toContain("axios");
    }
  });
});
