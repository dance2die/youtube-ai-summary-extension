import { analyzeVideoPipeline } from "../../src/offscreen/pipeline";
import type { ExtensionMessage } from "../../src/shared/types";

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type !== "RUN_OFFSCREEN_ANALYSIS") return false;

    const jobId = message.jobId;

    analyzeVideoPipeline(
      message.video,
      message.settings,
      (stage) => {
        try {
          const maybePromise = chrome.runtime.sendMessage({
            type: "ANALYSIS_PROGRESS",
            jobId,
            stage,
          } satisfies ExtensionMessage);
          if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === "function") {
            void (maybePromise as Promise<unknown>).catch(() => {});
          }
        } catch {
          // Fire-and-forget progress tick
        }
      },
      message.prefetchedVideoData,
    )
      .then((result) => {
        sendResponse({
          type: "ANALYSIS_RESULT",
          jobId,
          result,
        } satisfies ExtensionMessage);
      })
      .catch((err) => {
        sendResponse({
          type: "ANALYSIS_ERROR",
          jobId,
          error: err instanceof Error ? err.message : String(err),
        } satisfies ExtensionMessage);
      });

    return true; // Keep message channel open for async response
  },
);
