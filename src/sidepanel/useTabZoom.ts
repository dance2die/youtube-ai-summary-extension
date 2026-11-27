import { useEffect } from "react";

const MIN_RELATIVE_ZOOM = 0.75;
const MAX_RELATIVE_ZOOM = 2.0;

export function computeRelativeZoomPercent(
  tabZoom: number,
  defaultZoomFactor = 1,
): string {
  const safeZoom =
    typeof tabZoom === "number" && Number.isFinite(tabZoom) && tabZoom > 0
      ? tabZoom
      : 1;
  const safeDefault =
    typeof defaultZoomFactor === "number" &&
    Number.isFinite(defaultZoomFactor) &&
    defaultZoomFactor > 0
      ? defaultZoomFactor
      : 1;

  const relativeZoom = safeZoom / safeDefault;
  const clamped = Math.min(
    MAX_RELATIVE_ZOOM,
    Math.max(MIN_RELATIVE_ZOOM, relativeZoom),
  );
  return `${Math.round(clamped * 10000) / 100}%`;
}

export function useTabZoom(): void {
  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.tabs) {
      return;
    }

    let disposed = false;
    let activeTabId: number | null = null;
    let activeDefaultZoom = 1;

    const applyZoom = (tabZoom: number, defaultZoomFactor?: number) => {
      if (disposed) return;
      document.documentElement.style.fontSize = computeRelativeZoomPercent(
        tabZoom,
        defaultZoomFactor,
      );
    };

    const syncTabZoom = async (tabId: number) => {
      try {
        const [tabZoom, zoomSettings] = await Promise.all([
          chrome.tabs.getZoom(tabId),
          chrome.tabs.getZoomSettings
            ? chrome.tabs.getZoomSettings(tabId).catch(() => undefined)
            : Promise.resolve(undefined),
        ]);
        if (disposed || activeTabId !== tabId) return;
        const defaultZoom =
          zoomSettings &&
          typeof zoomSettings.defaultZoomFactor === "number" &&
          zoomSettings.defaultZoomFactor > 0
            ? zoomSettings.defaultZoomFactor
            : 1;
        activeDefaultZoom = defaultZoom;
        applyZoom(tabZoom, defaultZoom);
      } catch {
        // Ignore restricted tabs or unavailable chrome.tabs APIs
      }
    };

    const handleZoomChange = (zoomChangeInfo: {
      tabId: number;
      newZoomFactor: number;
      zoomSettings?: { defaultZoomFactor?: number };
    }) => {
      if (
        disposed ||
        activeTabId === null ||
        zoomChangeInfo.tabId !== activeTabId
      ) {
        return;
      }
      const settingsDefault = zoomChangeInfo.zoomSettings?.defaultZoomFactor;
      const defaultZoom =
        typeof settingsDefault === "number" && settingsDefault > 0
          ? settingsDefault
          : activeDefaultZoom;
      activeDefaultZoom = defaultZoom;
      applyZoom(zoomChangeInfo.newZoomFactor, defaultZoom);
    };

    const handleActivated = (activeInfo: { tabId: number }) => {
      if (disposed) return;
      activeTabId = activeInfo.tabId;
      void syncTabZoom(activeInfo.tabId);
    };

    const init = async () => {
      try {
        const tabs = await chrome.tabs?.query?.({
          active: true,
          currentWindow: true,
        });
        if (disposed) return;
        const tabId = tabs?.[0]?.id;
        if (typeof tabId === "number") {
          activeTabId = tabId;
          await syncTabZoom(tabId);
        }
      } catch {
        // Ignore restricted tabs or unavailable chrome.tabs APIs
      }
    };

    try {
      chrome.tabs?.onZoomChange?.addListener(handleZoomChange);
      chrome.tabs?.onActivated?.addListener(handleActivated);
    } catch {
      // Ignore listener registration errors
    }

    void init();

    return () => {
      disposed = true;
      try {
        chrome.tabs?.onZoomChange?.removeListener(handleZoomChange);
        chrome.tabs?.onActivated?.removeListener(handleActivated);
      } catch {
        // Ignore listener cleanup errors
      }
      document.documentElement.style.fontSize = "";
    };
  }, []);
}
