import { afterEach, describe, expect, it, mock } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from "../../shared/storage";
import type { ExtensionSettings } from "../../shared/types";
import { useExtensionSettings } from "../useExtensionSettings";

const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
const originalActEnvironment = Object.getOwnPropertyDescriptor(
  globalThis,
  "IS_REACT_ACT_ENVIRONMENT",
);

let root: Root | undefined;
let container: HTMLDivElement | undefined;

type SyncChangeListener = (
  changes: Record<string, chrome.storage.StorageChange>,
) => void;

function renderHook() {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  let latest: ExtensionSettings = DEFAULT_SETTINGS;

  function Harness() {
    latest = useExtensionSettings();
    return null;
  }

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  return {
    async mount() {
      await act(async () => {
        root?.render(createElement(Harness));
      });
    },
    async unmount() {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
        root = undefined;
      }
    },
    get current() {
      return latest;
    },
  };
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
  }
  root = undefined;
  container?.remove();
  container = undefined;
  if (originalChrome) {
    Object.defineProperty(globalThis, "chrome", originalChrome);
  } else {
    Reflect.deleteProperty(globalThis, "chrome");
  }
  if (originalActEnvironment) {
    Object.defineProperty(
      globalThis,
      "IS_REACT_ACT_ENVIRONMENT",
      originalActEnvironment,
    );
  } else {
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

describe("useExtensionSettings", () => {
  it("falls back to DEFAULT_SETTINGS safely when chrome.storage.sync is unavailable", async () => {
    Reflect.deleteProperty(globalThis, "chrome");
    const hook = renderHook();
    await hook.mount();
    expect(hook.current).toEqual(DEFAULT_SETTINGS);
  });

  it("reads settings on mount and reacts to live chrome.storage.sync.onChanged updates", async () => {
    const listeners = new Set<SyncChangeListener>();
    const syncStore: Record<string, unknown> = {
      [SETTINGS_STORAGE_KEY]: {
        useBuiltInAI: true,
        maxSavedSummaries: 42,
        allowMultiExpand: false,
      },
    };

    const addListener = mock((fn: SyncChangeListener) => {
      listeners.add(fn);
    });
    const removeListener = mock((fn: SyncChangeListener) => {
      listeners.delete(fn);
    });

    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(async (key: string) => ({ [key]: syncStore[key] })),
            onChanged: {
              addListener,
              removeListener,
            },
          },
        },
      },
    });

    const hook = renderHook();
    await hook.mount();

    expect(hook.current).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 42,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
    expect(addListener).toHaveBeenCalledTimes(1);

    // Emit unrelated key change — should be ignored
    await act(async () => {
      for (const listener of listeners) {
        listener({ otherKey: { newValue: { allowMultiExpand: true } } });
      }
    });
    expect(hook.current.allowMultiExpand).toBe(false);

    // Emit settings change toggling allowMultiExpand: true and autoExpandNextOnDelete: false
    await act(async () => {
      for (const listener of listeners) {
        listener({
          [SETTINGS_STORAGE_KEY]: {
            newValue: {
              useBuiltInAI: true,
              maxSavedSummaries: 999,
              allowMultiExpand: true,
              autoExpandNextOnDelete: false,
            },
          },
        });
      }
    });
    expect(hook.current).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 500,
      allowMultiExpand: true,
      autoExpandNextOnDelete: false,
    });

    // Emit malformed/cleared value — normalizes to defaults
    await act(async () => {
      for (const listener of listeners) {
        listener({
          [SETTINGS_STORAGE_KEY]: {
            newValue: { allowMultiExpand: "not-a-bool" },
          },
        });
      }
    });
    expect(hook.current).toEqual(DEFAULT_SETTINGS);

    // Unmount cleans up listener
    await hook.unmount();
    expect(removeListener).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it("ignores late getSettings() resolution after unmount", async () => {
    let resolveGet: ((value: Record<string, unknown>) => void) | undefined;
    const pendingGet = new Promise<Record<string, unknown>>((resolve) => {
      resolveGet = resolve;
    });

    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: mock(() => pendingGet),
            onChanged: {
              addListener: mock(() => {}),
              removeListener: mock(() => {}),
            },
          },
        },
      },
    });

    const hook = renderHook();
    await hook.mount();
    expect(hook.current).toEqual(DEFAULT_SETTINGS);

    await hook.unmount();

    await act(async () => {
      resolveGet?.({
        [SETTINGS_STORAGE_KEY]: {
          useBuiltInAI: true,
          maxSavedSummaries: 50,
          allowMultiExpand: true,
        },
      });
      await pendingGet;
    });

    expect(hook.current).toEqual(DEFAULT_SETTINGS);
  });
});
