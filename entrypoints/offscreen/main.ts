import { analyzeVideoPipeline } from "../../src/offscreen/pipeline";
import type { ExtensionMessage } from "../../src/shared/types";

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type !== "RUN_OFFSCREEN_ANALYSIS") return false;

    analyzeVideoPipeline(
      message.video,
      message.settings,
      message.prefetchedSegments,
      message.prefetchedChapters,
    )
      .then((result) => {
        sendResponse({ type: "ANALYSIS_RESULT", result } satisfies ExtensionMessage);
      })
      .catch((err) => {
        sendResponse({
          type: "ANALYSIS_ERROR",
          video: message.video,
          error: err instanceof Error ? err.message : String(err),
        } satisfies ExtensionMessage);
      });

    return true; // Keep message channel open for async response
  },
);
