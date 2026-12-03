import { useEffect, useState } from "react";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  clampMaxSavedSummaries,
  getSettings,
} from "../shared/storage";
import type { ExtensionSettings } from "../shared/types";

function normalizeSettings(raw: unknown): ExtensionSettings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SETTINGS };
  }
  const saved = raw as Partial<ExtensionSettings>;
  return {
    useBuiltInAI:
      typeof saved.useBuiltInAI === "boolean"
        ? saved.useBuiltInAI
        : DEFAULT_SETTINGS.useBuiltInAI,
    maxSavedSummaries: clampMaxSavedSummaries(saved.maxSavedSummaries),
    allowMultiExpand:
      typeof saved.allowMultiExpand === "boolean"
        ? saved.allowMultiExpand
        : DEFAULT_SETTINGS.allowMultiExpand,
  };
}

export function useExtensionSettings(): ExtensionSettings {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage?.sync) {
      return;
    }

    let cancelled = false;

    void getSettings()
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
      })
      .catch(() => {
        // Ignore storage read errors in restricted contexts.
      });

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (cancelled) return;
      if (SETTINGS_STORAGE_KEY in changes) {
        setSettings(normalizeSettings(changes[SETTINGS_STORAGE_KEY]?.newValue));
      }
    };

    chrome.storage.sync.onChanged?.addListener(handleStorageChange);

    return () => {
      cancelled = true;
      chrome.storage.sync.onChanged?.removeListener(handleStorageChange);
    };
  }, []);

  return settings;
}
