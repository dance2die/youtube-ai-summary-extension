import { afterEach, describe, expect, it } from "bun:test";
import {
  DEFAULT_SETTINGS,
  MAX_SAVED_SUMMARIES_LIMIT,
  MIN_SAVED_SUMMARIES_LIMIT,
  clampMaxSavedSummaries,
  getSettings,
  saveSettings,
} from "../storage";

const originalChrome = (globalThis as { chrome?: unknown }).chrome;

function installSyncStorageMock(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      sync: {
        async get(key: string) {
          return { [key]: store[key] };
        },
        async set(items: Record<string, unknown>) {
          Object.assign(store, items);
        },
      },
    },
  };
  return store;
}

afterEach(() => {
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
  }
});

describe("storage settings (chrome.storage.sync)", () => {
  it("exposes expected DEFAULT_SETTINGS", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
    });
    expect(MIN_SAVED_SUMMARIES_LIMIT).toBe(1);
    expect(MAX_SAVED_SUMMARIES_LIMIT).toBe(500);
  });

  it("clamps maxSavedSummaries to integer 1..500", () => {
    expect(clampMaxSavedSummaries(0)).toBe(1);
    expect(clampMaxSavedSummaries(-25)).toBe(1);
    expect(clampMaxSavedSummaries(501)).toBe(500);
    expect(clampMaxSavedSummaries(9999)).toBe(500);
    expect(clampMaxSavedSummaries(42.7)).toBe(43);
    expect(clampMaxSavedSummaries(42.2)).toBe(42);
    expect(clampMaxSavedSummaries(Number.NaN)).toBe(100);
    expect(clampMaxSavedSummaries(Number.POSITIVE_INFINITY)).toBe(100);
  });

  it("returns defaults when chrome.storage.sync is unavailable", async () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    expect(await getSettings()).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
    });
  });

  it("clamps out-of-range stored values when reading getSettings()", async () => {
    installSyncStorageMock({
      ytAiExtensionSettings: { useBuiltInAI: true, maxSavedSummaries: 900 },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 500,
    });

    installSyncStorageMock({
      ytAiExtensionSettings: { maxSavedSummaries: -3 },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 1,
    });
  });

  it("clamps and persists values in saveSettings()", async () => {
    const store = installSyncStorageMock();

    const saved = await saveSettings({ useBuiltInAI: true, maxSavedSummaries: 25.6 });
    expect(saved).toEqual({ useBuiltInAI: true, maxSavedSummaries: 26 });
    expect(store.ytAiExtensionSettings).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 26,
    });

    const clampedLow = await saveSettings({ maxSavedSummaries: 0 });
    expect(clampedLow).toEqual({ useBuiltInAI: true, maxSavedSummaries: 1 });

    const clampedHigh = await saveSettings({ maxSavedSummaries: 1200 });
    expect(clampedHigh).toEqual({ useBuiltInAI: true, maxSavedSummaries: 500 });
  });
});
