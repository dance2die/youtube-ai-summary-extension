import type { ExtensionSettings } from "./types";

export const MIN_SAVED_SUMMARIES_LIMIT = 1;
export const MAX_SAVED_SUMMARIES_LIMIT = 500;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  useBuiltInAI: false,
  maxSavedSummaries: 100,
  allowMultiExpand: false,
  autoExpandNextOnDelete: true,
};

export const SETTINGS_STORAGE_KEY = "ytAiExtensionSettings";

export function clampMaxSavedSummaries(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_SETTINGS.maxSavedSummaries;
  }
  const rounded = Math.round(value);
  return Math.min(
    MAX_SAVED_SUMMARIES_LIMIT,
    Math.max(MIN_SAVED_SUMMARIES_LIMIT, rounded),
  );
}

export function normalizeSettings(
  raw: unknown,
  fallback: ExtensionSettings = DEFAULT_SETTINGS,
): ExtensionSettings {
  if (!raw || typeof raw !== "object") {
    return { ...fallback };
  }
  const saved = raw as Partial<ExtensionSettings>;
  return {
    useBuiltInAI:
      typeof saved.useBuiltInAI === "boolean"
        ? saved.useBuiltInAI
        : fallback.useBuiltInAI,
    maxSavedSummaries:
      typeof saved.maxSavedSummaries === "number" &&
      Number.isFinite(saved.maxSavedSummaries)
        ? clampMaxSavedSummaries(saved.maxSavedSummaries)
        : fallback.maxSavedSummaries,
    allowMultiExpand:
      typeof saved.allowMultiExpand === "boolean"
        ? saved.allowMultiExpand
        : fallback.allowMultiExpand,
    autoExpandNextOnDelete:
      typeof saved.autoExpandNextOnDelete === "boolean"
        ? saved.autoExpandNextOnDelete
        : fallback.autoExpandNextOnDelete,
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === "undefined" || !chrome.storage?.sync) {
    return { ...DEFAULT_SETTINGS };
  }
  const data = await chrome.storage.sync.get(SETTINGS_STORAGE_KEY);
  return normalizeSettings(data[SETTINGS_STORAGE_KEY]);
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = normalizeSettings(partial, current);
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: next });
  }
  return next;
}
