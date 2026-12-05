import { afterEach, describe, expect, it } from "bun:test";
import {
  DEFAULT_SETTINGS,
  MAX_SAVED_SUMMARIES_LIMIT,
  MIN_SAVED_SUMMARIES_LIMIT,
  clampMaxSavedSummaries,
  getSettings,
  normalizeSettings,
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
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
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
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
  });

  it("clamps out-of-range stored values when reading getSettings()", async () => {
    installSyncStorageMock({
      ytAiExtensionSettings: { useBuiltInAI: true, maxSavedSummaries: 900 },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 500,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });

    installSyncStorageMock({
      ytAiExtensionSettings: { maxSavedSummaries: -3 },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 1,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
  });

  it("clamps and persists values in saveSettings()", async () => {
    const store = installSyncStorageMock();

    const saved = await saveSettings({ useBuiltInAI: true, maxSavedSummaries: 25.6 });
    expect(saved).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 26,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
    expect(store.ytAiExtensionSettings).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 26,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });

    const clampedLow = await saveSettings({ maxSavedSummaries: 0 });
    expect(clampedLow).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 1,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });

    const clampedHigh = await saveSettings({ maxSavedSummaries: 1200 });
    expect(clampedHigh).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 500,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
  });

  it("round-trips allowMultiExpand: true and falls back to false for non-boolean values", async () => {
    const store = installSyncStorageMock();

    const savedTrue = await saveSettings({ allowMultiExpand: true });
    expect(savedTrue).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
      allowMultiExpand: true,
      autoExpandNextOnDelete: true,
    });
    expect(store.ytAiExtensionSettings).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
      allowMultiExpand: true,
      autoExpandNextOnDelete: true,
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
      allowMultiExpand: true,
      autoExpandNextOnDelete: true,
    });

    // Preserves current allowMultiExpand when omitted in partial saveSettings()
    const preserved = await saveSettings({ useBuiltInAI: true });
    expect(preserved.allowMultiExpand).toBe(true);

    // Non-boolean stored value falls back to false in getSettings()
    installSyncStorageMock({
      ytAiExtensionSettings: { allowMultiExpand: "yes" },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: false,
      maxSavedSummaries: 100,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
  });

  it("normalizes missing or invalid fields against fallback in normalizeSettings()", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("bad-value")).toEqual(DEFAULT_SETTINGS);

    const customFallback = {
      useBuiltInAI: true,
      maxSavedSummaries: 42,
      allowMultiExpand: true,
      autoExpandNextOnDelete: false,
    };

    expect(normalizeSettings(undefined, customFallback)).toEqual(customFallback);
    expect(
      normalizeSettings(
        {
          useBuiltInAI: "not-bool",
          maxSavedSummaries: Number.NaN,
          allowMultiExpand: 1,
          autoExpandNextOnDelete: "no",
        },
        customFallback,
      ),
    ).toEqual(customFallback);

    expect(
      normalizeSettings({ maxSavedSummaries: 75.4 }, customFallback),
    ).toEqual({
      ...customFallback,
      maxSavedSummaries: 75,
    });
  });

  it("defaults autoExpandNextOnDelete to true on legacy v1.2.0 records and round-trips false", async () => {
    // Legacy v1.2.0 record without autoExpandNextOnDelete
    installSyncStorageMock({
      ytAiExtensionSettings: {
        useBuiltInAI: true,
        maxSavedSummaries: 50,
        allowMultiExpand: false,
      },
    });
    expect(await getSettings()).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 50,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });

    // Save autoExpandNextOnDelete: false without altering other fields
    const savedFalse = await saveSettings({ autoExpandNextOnDelete: false });
    expect(savedFalse).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 50,
      allowMultiExpand: false,
      autoExpandNextOnDelete: false,
    });

    // Subsequent partial save omitting autoExpandNextOnDelete preserves false
    const preserved = await saveSettings({ allowMultiExpand: true });
    expect(preserved).toEqual({
      useBuiltInAI: true,
      maxSavedSummaries: 50,
      allowMultiExpand: true,
      autoExpandNextOnDelete: false,
    });
  });
});
