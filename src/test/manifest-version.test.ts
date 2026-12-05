import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import wxtConfig from "../../wxt.config";

const ROOT_DIR = path.resolve(import.meta.dir, "../..");

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

function isValidChromeWebStoreVersion(version: string): boolean {
  const parts = version.split(".");
  if (parts.length < 1 || parts.length > 4) {
    return false;
  }

  return parts.every((part) => {
    if (!/^\d+$/.test(part)) {
      return false;
    }
    const num = Number(part);
    return Number.isInteger(num) && num >= 0 && num <= 65535;
  });
}

describe("extension manifest version", () => {
  const pkg = readJson<{ version: string }>(path.join(ROOT_DIR, "package.json"));

  it("uses a valid Chrome Web Store version format in package.json", () => {
    expect(typeof pkg.version).toBe("string");
    expect(isValidChromeWebStoreVersion(pkg.version)).toBe(true);
  });

  it("does not hardcode manifest.version in wxt.config.ts", async () => {
    const manifest = await (typeof wxtConfig.manifest === "function"
      ? wxtConfig.manifest({
          browser: "chrome",
          manifestVersion: 3,
          mode: "production",
          command: "build",
        })
      : wxtConfig.manifest);

    expect(manifest?.version).toBeUndefined();
  });

  it("matches package.json version in any built .output/*/manifest.json", () => {
    const outputDir = path.join(ROOT_DIR, ".output");
    if (!existsSync(outputDir)) {
      return;
    }

    const builtManifests = readdirSync(outputDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(outputDir, entry.name, "manifest.json"))
      .filter((manifestPath) => existsSync(manifestPath));

    for (const manifestPath of builtManifests) {
      const builtManifest = readJson<{ version?: string }>(manifestPath);
      expect({
        file: path.relative(ROOT_DIR, manifestPath),
        version: builtManifest.version,
      }).toEqual({
        file: path.relative(ROOT_DIR, manifestPath),
        version: pkg.version,
      });
    }
  });
});
