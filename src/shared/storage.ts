import type { ExtensionSettings } from "./types";

export const DEFAULT_SETTINGS: ExtensionSettings = {
  useBuiltInAI: false,
};

const STORAGE_KEY = "ytAiExtensionSettings";

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === "undefined" || !chrome.storage?.sync) {
    return { ...DEFAULT_SETTINGS };
  }
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  const saved = data[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
  };
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = { ...current, ...partial };
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    await chrome.storage.sync.set({ [STORAGE_KEY]: next });
  }
  return next;
}
