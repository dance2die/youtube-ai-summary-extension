import { afterEach, describe, expect, it, mock } from "bun:test";
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SETTINGS_STORAGE_KEY } from "../../shared/storage";
import { SettingsPanel } from "../SettingsPanel";

const originalModel = Object.getOwnPropertyDescriptor(globalThis, "LanguageModel");
const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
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
  if (originalChrome) Object.defineProperty(globalThis, "chrome", originalChrome);
  else Reflect.deleteProperty(globalThis, "chrome");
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

  it("sets a device-width viewport in the options and sidepanel pages", () => {
    for (const entry of ["options", "sidepanel"]) {
      const html = readFileSync(new URL(`../../../entrypoints/${entry}/index.html`, import.meta.url), "utf8");
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.querySelector('meta[name="viewport"]')?.getAttribute("content"))
        .toBe("width=device-width, initial-scale=1");
    }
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

  it("renders maxSavedSummaries with default 100, clamps out-of-range values, and persists via chrome.storage.sync", async () => {
    const syncStore: Record<string, unknown> = {};
    const setMock = mock(async (items: Record<string, unknown>) => {
      Object.assign(syncStore, items);
    });
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(async (key: string) => ({ [key]: syncStore[key] })),
            set: setMock,
          },
        },
      },
    });

    await renderSettings("available");
    const input = container?.querySelector('input[type="number"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input?.value).toBe("100");
    expect(input?.min).toBe("1");
    expect(input?.max).toBe("500");

    // Update to valid value 25
    await act(async () => {
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      nativeValueSetter?.call(input, "25");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      input?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(setMock).toHaveBeenCalled();
    expect((syncStore[SETTINGS_STORAGE_KEY] as { maxSavedSummaries: number }).maxSavedSummaries).toBe(25);
    expect(container?.textContent).toContain("Saved");

    // Clamp > 500 to 500 on blur/change
    await act(async () => {
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      nativeValueSetter?.call(input, "999");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      input?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect((syncStore[SETTINGS_STORAGE_KEY] as { maxSavedSummaries: number }).maxSavedSummaries).toBe(500);
    expect(input?.value).toBe("500");

    // Clamp < 1 to 1
    await act(async () => {
      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      nativeValueSetter?.call(input, "0");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      input?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect((syncStore[SETTINGS_STORAGE_KEY] as { maxSavedSummaries: number }).maxSavedSummaries).toBe(1);
    expect(input?.value).toBe("1");
  });

  it("renders updated heading with extension icon and non-affiliation disclaimer footer", async () => {
    const text = await renderSettings("available");
    expect(text).toContain("Local AI Summaries for YouTube");
    expect(text).not.toContain("✦ YouTube AI Insight Settings");

    const icon = container?.querySelector('img[src="/icon/32.png"]') as HTMLImageElement | null;
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("alt")).toBe("");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");

    expect(text).toContain(
      "Independent extension. Not affiliated with, endorsed by, or sponsored by Google LLC or YouTube. YouTube is a trademark of Google LLC.",
    );
  });

  it("includes 2-step model download instructions with on-device-internals URLs and browser tab switcher", async () => {
    await renderSettings("downloadable");

    const chromeTab = container?.querySelector('[data-testid="browser-tab-chrome"]') as HTMLButtonElement | null;
    const edgeTab = container?.querySelector('[data-testid="browser-tab-edge"]') as HTMLButtonElement | null;
    expect(chromeTab).not.toBeNull();
    expect(edgeTab).not.toBeNull();

    const chromePanel = container?.querySelector('[data-testid="browser-panel-chrome"]') as HTMLElement | null;
    const edgePanel = container?.querySelector('[data-testid="browser-panel-edge"]') as HTMLElement | null;
    expect(chromePanel).not.toBeNull();
    expect(edgePanel).not.toBeNull();

    // Default (non-Edge UA) shows Chrome panel and hides Edge panel
    expect(chromeTab?.getAttribute("aria-selected")).toBe("true");
    expect(chromePanel?.hidden).toBe(false);
    expect(edgePanel?.hidden).toBe(true);

    expect(chromePanel?.textContent).toContain("chrome://on-device-internals");
    expect(chromePanel?.textContent).toContain("Broker State");
    expect(chromePanel?.textContent).toContain("prompt_api");
    expect(chromePanel?.textContent).toContain("nano_v3_gpu_component");

    // Switch to Edge tab
    await act(async () => {
      edgeTab?.click();
    });
    expect(edgeTab?.getAttribute("aria-selected")).toBe("true");
    expect(edgePanel?.hidden).toBe(false);
    expect(chromePanel?.hidden).toBe(true);

    expect(edgePanel?.textContent).toContain("edge://on-device-internals");
    expect(edgePanel?.textContent).toContain("Broker State");
    expect(edgePanel?.textContent).toContain("prompt_api");
    expect(edgePanel?.textContent).toContain("edge_base_model");
  });

  it("re-checks Built-in AI availability when the Refresh button is clicked", async () => {
    let currentStatus = "downloadable";
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
    Object.defineProperty(globalThis, "LanguageModel", {
      configurable: true,
      value: { availability: async () => currentStatus },
    });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<SettingsPanel />);
    });

    expect(container.textContent).toContain("Model download required");

    const refreshBtn = container.querySelector('[data-testid="refresh-ai-status"]') as HTMLButtonElement | null;
    expect(refreshBtn).not.toBeNull();

    currentStatus = "available";
    await act(async () => {
      refreshBtn?.click();
    });

    expect(container.textContent).toContain("Available in settings page");
  });

  it("renders allowMultiExpand checkbox unchecked by default, persists toggles, and shows Saved toast", async () => {
    const syncStore: Record<string, unknown> = {};
    const setMock = mock(async (items: Record<string, unknown>) => {
      Object.assign(syncStore, items);
    });
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(async (key: string) => ({ [key]: syncStore[key] })),
            set: setMock,
          },
        },
      },
    });

    const text = await renderSettings("available");
    expect(text).toContain("Allow expanding multiple summaries at once");
    expect(text).toContain(
      "Keep multiple cards open in the Side Panel instead of collapsing the previous one.",
    );

    const checkbox = container?.querySelector(
      '[data-testid="allow-multi-expand-checkbox"]',
    ) as HTMLInputElement | null;
    expect(checkbox).not.toBeNull();
    expect(checkbox?.type).toBe("checkbox");
    expect(checkbox?.checked).toBe(false);

    // Toggle on
    await act(async () => {
      checkbox?.click();
    });
    expect(checkbox?.checked).toBe(true);
    expect(setMock).toHaveBeenCalled();
    expect(
      (syncStore[SETTINGS_STORAGE_KEY] as { allowMultiExpand: boolean }).allowMultiExpand,
    ).toBe(true);
    expect(container?.textContent).toContain("Saved");

    // Toggle off
    await act(async () => {
      checkbox?.click();
    });
    expect(checkbox?.checked).toBe(false);
    expect(
      (syncStore[SETTINGS_STORAGE_KEY] as { allowMultiExpand: boolean }).allowMultiExpand,
    ).toBe(false);
  });

  it("hydrates allowMultiExpand checkbox as checked when stored value is true", async () => {
    const syncStore: Record<string, unknown> = {
      [SETTINGS_STORAGE_KEY]: {
        useBuiltInAI: false,
        maxSavedSummaries: 100,
        allowMultiExpand: true,
      },
    };
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(async (key: string) => ({ [key]: syncStore[key] })),
            set: mock(async (items: Record<string, unknown>) => {
              Object.assign(syncStore, items);
            }),
          },
        },
      },
    });

    await renderSettings("available");
    const checkbox = container?.querySelector(
      '[data-testid="allow-multi-expand-checkbox"]',
    ) as HTMLInputElement | null;
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(true);
  });

  it("renders autoExpandNextOnDelete checked by default, persists toggles, and shows paused state when allowMultiExpand is enabled", async () => {
    const syncStore: Record<string, unknown> = {};
    const setMock = mock(async (items: Record<string, unknown>) => {
      Object.assign(syncStore, items);
    });
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(async (key: string) => ({ [key]: syncStore[key] })),
            set: setMock,
          },
        },
      },
    });

    const text = await renderSettings("available");
    expect(text).toContain("Auto-expand next summary after removing");
    expect(text).toContain(
      "Automatically open the next ready summary after removing an expanded card. Skipped when 'Allow expanding multiple summaries at once' is enabled.",
    );

    const autoExpandCard = container?.querySelector(
      '[data-testid="auto-expand-next-card"]',
    ) as HTMLElement | null;
    const autoExpandCheckbox = container?.querySelector(
      '[data-testid="auto-expand-next-checkbox"]',
    ) as HTMLInputElement | null;
    const multiExpandCheckbox = container?.querySelector(
      '[data-testid="allow-multi-expand-checkbox"]',
    ) as HTMLInputElement | null;

    expect(autoExpandCard).not.toBeNull();
    expect(autoExpandCheckbox).not.toBeNull();
    expect(autoExpandCheckbox?.checked).toBe(true);
    expect(autoExpandCheckbox?.disabled).toBe(false);
    expect(autoExpandCheckbox?.getAttribute("aria-describedby")).toBeNull();
    expect(
      container?.querySelector('[data-testid="auto-expand-next-paused-note"]'),
    ).toBeNull();

    // Enable allowMultiExpand -> paused note renders, card dims, checkbox remains interactive and preserves checked=true
    await act(async () => {
      multiExpandCheckbox?.click();
    });
    const pausedNote = container?.querySelector(
      '[data-testid="auto-expand-next-paused-note"]',
    ) as HTMLElement | null;
    expect(pausedNote).not.toBeNull();
    expect(pausedNote?.textContent).toBe(
      "Paused while multiple expanded summaries are enabled",
    );
    expect(autoExpandCheckbox?.getAttribute("aria-describedby")).toBe(
      "auto-expand-next-paused-note",
    );
    expect(autoExpandCheckbox?.disabled).toBe(false);
    expect(autoExpandCheckbox?.checked).toBe(true);
    expect(autoExpandCard?.style.opacity).toBe("0.72");

    // Toggle autoExpandNextOnDelete off while paused -> persists false
    await act(async () => {
      autoExpandCheckbox?.click();
    });
    expect(autoExpandCheckbox?.checked).toBe(false);
    expect(
      (syncStore[SETTINGS_STORAGE_KEY] as { autoExpandNextOnDelete: boolean })
        .autoExpandNextOnDelete,
    ).toBe(false);
    expect(container?.textContent).toContain("Saved");

    // Disable allowMultiExpand -> paused note disappears, stored false value is preserved
    await act(async () => {
      multiExpandCheckbox?.click();
    });
    expect(
      container?.querySelector('[data-testid="auto-expand-next-paused-note"]'),
    ).toBeNull();
    expect(autoExpandCheckbox?.getAttribute("aria-describedby")).toBeNull();
    expect(autoExpandCheckbox?.checked).toBe(false);
  });
});
