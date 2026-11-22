import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SettingsPanel } from "../SettingsPanel";
import { setToolbarPopupWidth } from "../popup-layout";

const originalModel = Object.getOwnPropertyDescriptor(globalThis, "LanguageModel");
const originalActEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
let root: Root | undefined;
let container: HTMLDivElement | undefined;

async function renderSettings(status: string): Promise<string> {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  Object.defineProperty(globalThis, "LanguageModel", {
    configurable: true,
    value: { availability: async () => status },
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<SettingsPanel />);
  });
  return container.textContent ?? "";
}

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
  if (originalModel) Object.defineProperty(globalThis, "LanguageModel", originalModel);
  else Reflect.deleteProperty(globalThis, "LanguageModel");
  if (originalActEnvironment) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", originalActEnvironment);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

describe("built-in AI setup guidance", () => {
  it("uses a fluid border-box container instead of a fixed minimum width", async () => {
    await renderSettings("available");
    const panel = container?.firstElementChild as HTMLElement;
    expect(panel.style.width).toBe("100%");
    expect(panel.style.boxSizing).toBe("border-box");
    expect(panel.style.minWidth).toBe("");
  });

  it("sets a device-width viewport in the options page and popup", () => {
    for (const entry of ["options", "popup"]) {
      const html = readFileSync(new URL(`../../../entrypoints/${entry}/index.html`, import.meta.url), "utf8");
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.querySelector('meta[name="viewport"]')?.getAttribute("content"))
        .toBe("width=device-width, initial-scale=1");
    }
  });

  it("gives the toolbar popup a usable preferred width without exceeding the viewport", () => {
    const html = readFileSync(new URL("../../../entrypoints/popup/index.html", import.meta.url), "utf8");
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("style")?.textContent).toMatch(/width:\s*min\(420px,\s*100%\)/);
  });

  it("sets a preferred width only for an actual toolbar popup", () => {
    const toolbarBody = document.createElement("div");
    const pageBody = document.createElement("div");
    setToolbarPopupWidth(toolbarBody, window, [window]);
    setToolbarPopupWidth(pageBody, window, []);
    expect(toolbarBody.style.width).toBe("420px");
    expect(pageBody.style.width).toBe("");
  });

  it("shows a checking state until availability resolves", async () => {
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
    let resolveStatus: (status: string) => void = () => {};
    const pendingStatus = new Promise<string>((resolve) => { resolveStatus = resolve; });
    Object.defineProperty(globalThis, "LanguageModel", {
      configurable: true,
      value: { availability: () => pendingStatus },
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root?.render(<SettingsPanel />));
    expect(container.textContent).toContain("Checking model availability");
    await act(async () => resolveStatus("available"));
    expect(container.textContent).toContain("Available in settings page");
  });

  it("shows current flags without requiring old Chrome flags", async () => {
    const text = await renderSettings("available");
    expect(text).toContain("edge://flags/#edge-prompt-api");
    expect(text).toContain("chrome://flags/#prompt-api");
    expect(text).not.toContain("edge-llm-prompt-api-for-phi-mini");
    expect(text).not.toContain("prompt-api-for-gemini-nano");
    expect(text).not.toContain("optimization-guide-on-device-model");
    expect(text).not.toContain("BypassPrefRequirement");
    expect(text).toContain("Chrome may not require a flag");
    expect(container?.querySelector('a[href="https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api"]')).not.toBeNull();
  });

  it("identifies ready status as settings-page availability, not active inference", async () => {
    const text = await renderSettings("available");
    expect(text).toContain("Available in settings page");
    expect(text).toContain("Offscreen availability may differ");
    expect(text).not.toContain("On-device model active");
  });

  it("does not claim the extension starts a downloadable model", async () => {
    const text = await renderSettings("downloadable");
    expect(text).toContain("Model download required");
    expect(text).toContain("This extension does not start the download");
    expect(text).not.toContain("Downloadable on first use");
  });

  it("distinguishes a download in progress from an unavailable model", async () => {
    const text = await renderSettings("downloading");
    expect(text).toContain("Model download in progress");
    expect(text).toContain("This extension does not start the download");
  });

  it("does not assume a missing flag caused an unavailable model", async () => {
    const text = await renderSettings("unavailable");
    expect(text).toContain("Unavailable in settings page");
    expect(text).not.toContain("Flag Setup Required");
  });
});
