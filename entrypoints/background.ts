import { classifyVideo } from "../src/shared/classifier";
import { getSettings } from "../src/shared/storage";
import type {
  ExtensionMessage,
  TimestampBullet,
  TranscriptSegment,
  VideoMetadata,
} from "../src/shared/types";

const MENU_ID = "yt-ai-insight-context-item";
let lastContextVideo: VideoMetadata | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  if (!chrome.offscreen) return;
  const offscreenUrl = chrome.runtime.getURL("offscreen.html");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existingContexts = await (chrome.runtime as any).getContexts?.({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [offscreenUrl],
  });

  if (existingContexts && existingContexts.length > 0) return;

  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: "Run on-device Desert Ant, open-jev, and Built-in AI video analysis",
  });
}

async function runAnalysisForTab(
  tabId: number,
  video: VideoMetadata,
  prefetchedSegments?: TranscriptSegment[],
  prefetchedChapters?: TimestampBullet[],
): Promise<void> {
  try {
    await ensureOffscreenDocument();
    const settings = await getSettings();

    const response = (await chrome.runtime.sendMessage({
      type: "RUN_OFFSCREEN_ANALYSIS",
      video,
      settings,
      prefetchedSegments,
      prefetchedChapters,
    } satisfies ExtensionMessage)) as ExtensionMessage | undefined;

    if (response?.type === "ANALYSIS_RESULT") {
      await chrome.tabs.sendMessage(tabId, response);
    } else if (response?.type === "ANALYSIS_ERROR") {
      await chrome.tabs.sendMessage(tabId, response);
    }
  } catch (err) {
    await chrome.tabs.sendMessage(tabId, {
      type: "ANALYSIS_ERROR",
      video,
      error: err instanceof Error ? err.message : String(err),
    } satisfies ExtensionMessage);
  }
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "AI: Summary",
      contexts: ["all"],
      documentUrlPatterns: ["*://*.youtube.com/*"],
    });
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender) => {
    if (message.type === "UPDATE_CONTEXT_MENU") {
      lastContextVideo = message.video;
      const { menuLabel } = classifyVideo(message.video.title, message.video.isShorts);
      chrome.contextMenus.update(MENU_ID, { title: menuLabel }).catch(() => {});
      return;
    }

    if (message.type === "ANALYZE_VIDEO" && sender.tab?.id !== undefined) {
      void runAnalysisForTab(
        sender.tab.id,
        message.video,
        message.prefetchedSegments,
        message.prefetchedChapters,
      );
    }
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== MENU_ID || !tab?.id || !lastContextVideo) return;
    // Ask the tab's content script to fetch captions same-origin and trigger analysis,
    // falling back to offscreen if tab messaging fails.
    chrome.tabs
      .sendMessage(tab.id, {
        type: "ANALYZE_VIDEO",
        video: lastContextVideo,
      } satisfies ExtensionMessage)
      .catch(() => {
        if (tab.id !== undefined && lastContextVideo) {
          void runAnalysisForTab(tab.id, lastContextVideo);
        }
      });
  });
});
