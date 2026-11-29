import { observeYouTubeThreeDotMenu } from "../src/content/menu-injector";
import { showQueueToast } from "../src/content/toast";
import {
  extractVideoMetadataFromElement,
  findVideoMetadataById,
  getCachedVideoMetadata,
  setCachedVideoTarget,
} from "../src/content/youtube-dom";
import { requestAddToYouTubeQueue } from "../src/content/youtube-queue-client";
import { fetchYouTubeTranscriptFromTab } from "../src/content/youtube-transcript";
import type {
  AddToYouTubeQueueResponse,
  EnqueueStatus,
  ExtensionMessage,
  VideoMetadata,
} from "../src/shared/types";

let hoverTimer: ReturnType<typeof setTimeout> | null = null;

export function shouldResetSessionOnLoad(
  pathname: string,
  navEntries?: ArrayLike<{ type?: string }>,
): boolean {
  const entries =
    navEntries ??
    (typeof performance !== "undefined"
      ? (performance.getEntriesByType("navigation") as ArrayLike<{ type?: string }>)
      : []);
  const firstEntry = entries[0];
  return firstEntry?.type === "reload" && !pathname.startsWith("/watch");
}

function updateActiveCardFromTarget(target: EventTarget | null, immediate = false): void {
  if (!(target instanceof Element)) return;
  const extracted = extractVideoMetadataFromElement(target);
  if (!extracted) return;

  const prev = getCachedVideoMetadata();
  setCachedVideoTarget(extracted.metadata);

  if (prev?.videoId === extracted.metadata.videoId && !immediate) return;

  const sendUpdate = () => {
    chrome.runtime
      .sendMessage({
        type: "UPDATE_CONTEXT_MENU",
        video: extracted.metadata,
      } satisfies ExtensionMessage)
      .catch(() => {});
  };

  if (immediate) {
    if (hoverTimer) clearTimeout(hoverTimer);
    sendUpdate();
  } else {
    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(sendUpdate, 40);
  }
}

function enqueueVideo(video: VideoMetadata): void {
  chrome.runtime
    .sendMessage({
      type: "ENQUEUE_VIDEO",
      video,
    } satisfies ExtensionMessage)
    .then((response: { status?: EnqueueStatus } | undefined) => {
      if (response?.status) {
        showQueueToast(response.status, video.title);
      }
    })
    .catch((err) => console.error("[YT-AI] Failed to enqueue video:", err));
}

export default defineContentScript({
  matches: ["*://*.youtube.com/*"],
  main() {
    // 0. Reset session queue on non-/watch YouTube feed reload
    if (shouldResetSessionOnLoad(location.pathname)) {
      chrome.runtime
        .sendMessage({ type: "RESET_SESSION_QUEUE" } satisfies ExtensionMessage)
        .catch(() => {});
    }

    // 1. Proactively update context menu label on hover & right-click pointerdown (REQ-1.1)
    document.addEventListener("pointerenter", (e) => updateActiveCardFromTarget(e.target), true);
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (
          e.button === 2 ||
          (e.target instanceof Element &&
            e.target.closest("#menu, ytd-menu-renderer, button[aria-label*='Action menu' i], button[aria-label*='More actions' i]"))
        ) {
          updateActiveCardFromTarget(e.target, true);
        }
      },
      true,
    );
    document.addEventListener("contextmenu", (e) => updateActiveCardFromTarget(e.target, true), true);

    // 2. Inject dynamic item into YouTube's 3-dot (⋮) menu (REQ-1.5)
    observeYouTubeThreeDotMenu(getCachedVideoMetadata, enqueueVideo);

    // 3. Receive toast notifications from Background (e.g. after right-click context menu enqueue)
    //    and answer metadata lookups for the right-clicked video.
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === "QUEUE_TOAST") {
        showQueueToast(message.status, message.title);
        return;
      }
      if (message.type === "GET_VIDEO_METADATA") {
        sendResponse({ video: findVideoMetadataById(message.videoId) });
        return;
      }
      if (message.type === "ADD_TO_YOUTUBE_QUEUE") {
        requestAddToYouTubeQueue(message.videoId).then(sendResponse, () =>
          sendResponse({
            ok: false,
            error: "Could not add video to YouTube queue.",
          } satisfies AddToYouTubeQueueResponse),
        );
        return true;
      }
      if (message.type === "FETCH_YOUTUBE_TRANSCRIPT") {
        fetchYouTubeTranscriptFromTab(message.videoId, message.preferredLang).then(sendResponse, () =>
          sendResponse({ segments: null, chapters: [] }),
        );
        return true;
      }
    });
  },
});
