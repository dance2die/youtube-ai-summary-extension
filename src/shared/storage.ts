import type { ExtensionSettings } from "./types";

export const MIN_SAVED_SUMMARIES_LIMIT = 1;
export const MAX_SAVED_SUMMARIES_LIMIT = 500;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  useBuiltInAI: false,
  maxSavedSummaries: 100,
  allowMultiExpand: false,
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

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === "undefined" || !chrome.storage?.sync) {
    return { ...DEFAULT_SETTINGS };
  }
  const data = await chrome.storage.sync.get(SETTINGS_STORAGE_KEY);
  const saved = data[SETTINGS_STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    useBuiltInAI:
      typeof saved?.useBuiltInAI === "boolean"
        ? saved.useBuiltInAI
        : DEFAULT_SETTINGS.useBuiltInAI,
    maxSavedSummaries: clampMaxSavedSummaries(saved?.maxSavedSummaries),
    allowMultiExpand:
      typeof saved?.allowMultiExpand === "boolean"
        ? saved.allowMultiExpand
        : DEFAULT_SETTINGS.allowMultiExpand,
  };
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = {
    useBuiltInAI:
      typeof partial.useBuiltInAI === "boolean"
        ? partial.useBuiltInAI
        : current.useBuiltInAI,
    maxSavedSummaries:
      partial.maxSavedSummaries !== undefined
        ? clampMaxSavedSummaries(partial.maxSavedSummaries)
        : current.maxSavedSummaries,
    allowMultiExpand:
      typeof partial.allowMultiExpand === "boolean"
        ? partial.allowMultiExpand
        : current.allowMultiExpand,
  };
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    await chrome.storage.sync.set({ [SETTINGS_STORAGE_KEY]: next });
  }
  return next;
}
