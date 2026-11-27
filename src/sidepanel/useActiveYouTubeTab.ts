import { useEffect, useState } from "react";
import { isYouTubeWatchQueueTabUrl } from "../shared/youtube-url";

export interface ActiveYouTubeTabState {
  tabId: number | null;
  isYouTubeTab: boolean;
}

export function useActiveYouTubeTab(): ActiveYouTubeTabState {
  const [state, setState] = useState<ActiveYouTubeTabState>({
    tabId: null,
    isYouTubeTab: false,
  });

  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.tabs) {
      return;
    }

    let disposed = false;
    let syncSeq = 0;
    let currentWindowId: number | null = null;
    let currentActiveTabId: number | null = null;

    const syncActiveTab = async () => {
      const seq = ++syncSeq;
      try {
        const tabs = await chrome.tabs?.query?.({
          active: true,
          currentWindow: true,
        });
        if (disposed || seq !== syncSeq) return;

        const tab = tabs?.[0];
        if (typeof tab?.windowId === "number") {
          currentWindowId = tab.windowId;
        }
        currentActiveTabId = typeof tab?.id === "number" ? tab.id : null;
        setState({
          tabId: currentActiveTabId,
          isYouTubeTab: isYouTubeWatchQueueTabUrl(tab?.url),
        });
      } catch {
        if (disposed || seq !== syncSeq) return;
        currentActiveTabId = null;
        setState({ tabId: null, isYouTubeTab: false });
      }
    };

    const handleActivated = (activeInfo: {
      tabId: number;
      windowId?: number;
    }) => {
      if (disposed) return;
      if (
        currentWindowId !== null &&
        typeof activeInfo.windowId === "number" &&
        activeInfo.windowId !== currentWindowId
      ) {
        return;
      }
      void syncActiveTab();
    };

    const handleUpdated = (
      tabId: number,
      changeInfo: { status?: string; url?: string },
      tab?: { url?: string },
    ) => {
      if (disposed || currentActiveTabId === null || tabId !== currentActiveTabId) {
        return;
      }
      if (
        changeInfo.url !== undefined ||
        changeInfo.status === "loading" ||
        changeInfo.status === "complete"
      ) {
        setState({
          tabId: currentActiveTabId,
          isYouTubeTab: isYouTubeWatchQueueTabUrl(changeInfo.url ?? tab?.url),
        });
      }
    };

    try {
      chrome.tabs?.onActivated?.addListener(handleActivated);
      chrome.tabs?.onUpdated?.addListener(handleUpdated);
    } catch {
      // Ignore listener registration errors in restricted or mocked environments
    }

    void syncActiveTab();

    return () => {
      disposed = true;
      try {
        chrome.tabs?.onActivated?.removeListener(handleActivated);
        chrome.tabs?.onUpdated?.removeListener(handleUpdated);
      } catch {
        // Ignore listener cleanup errors
      }
    };
  }, []);

  return state;
}
