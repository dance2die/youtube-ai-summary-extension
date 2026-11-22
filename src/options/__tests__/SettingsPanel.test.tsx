import { afterEach, describe, expect, it } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SettingsPanel } from "../SettingsPanel";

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
