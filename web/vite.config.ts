import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Reads the canonical repository version from `../VERSION`, falling back to
 * `package.json` if the root file is unavailable.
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
  return pkg.version ?? "0.1.0";
}

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion()),
  },
  build: {
    target: "esnext",
  },
});
