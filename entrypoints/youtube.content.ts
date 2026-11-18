import {
  formatPlainTextSummary,
  renderAnalysisToConsole,
} from "../src/content/console-ui/render";
import { observeYouTubeThreeDotMenu } from "../src/content/menu-injector";
import {
  extractVideoMetadataFromElement,
  getCachedVideoCard,
  getCachedVideoMetadata,
  setCachedVideoTarget,
  triggerAddToQueueOnCard,
} from "../src/content/youtube-dom";
import { fetchYouTubeVideoData } from "../src/offscreen/caption-fetcher";
import { detectOutputLang } from "../src/shared/classifier";
import type { AnalysisResult, ExtensionMessage, VideoMetadata } from "../src/shared/types";

let latestResult: AnalysisResult | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

function updateActiveCardFromTarget(target: EventTarget | null, immediate = false): void {
  if (!(target instanceof Element)) return;
  const extracted = extractVideoMetadataFromElement(target);
  if (!extracted) return;

  const prev = getCachedVideoMetadata();
  setCachedVideoTarget(extracted.card, extracted.metadata);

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

async function triggerAnalysis(video: VideoMetadata): Promise<void> {
  console.info(`%c✦ Analyzing: ${video.title}...`, "color:#A8C7FA;font-weight:bold;");
  const lang = detectOutputLang(video.title);
  const { segments, chapters } = await fetchYouTubeVideoData(video.videoId, lang);

  chrome.runtime
    .sendMessage({
      type: "ANALYZE_VIDEO",
      video,
      prefetchedSegments: segments ?? undefined,
      prefetchedChapters: chapters.length > 0 ? chapters : undefined,
    } satisfies ExtensionMessage)
    .catch((err) => console.error("[YT-AI] Failed to send analysis request:", err));
}

async function handleConsoleAction(
  action: "open" | "queue" | "jump" | "copy",
  index = 1,
): Promise<void> {
  const result = latestResult;
  const video = result?.video || getCachedVideoMetadata();
  if (!video) {
    console.warn("[YT-AI] No active video card selected yet.");
    return;
  }

  switch (action) {
    case "open":
      window.open(video.videoUrl, "_blank", "noopener");
      break;
    case "queue": {
      const ok = await triggerAddToQueueOnCard(getCachedVideoCard());
      console.info(
        ok
          ? `%c✓ Added to YouTube Queue: ${video.title}`
          : "%c⚠ Could not find YouTube's Add to Queue button on this card.",
        "color:#6DD58C;",
      );
      break;
    }
    case "jump": {
      const moment = result?.keyMoments[index - 1];
      const targetUrl = moment
        ? `${video.videoUrl}${video.videoUrl.includes("?") ? "&" : "?"}t=${moment.seconds}s`
        : video.videoUrl;
      window.open(targetUrl, "_blank", "noopener");
      break;
    }
    case "copy": {
      if (result) {
        await navigator.clipboard.writeText(formatPlainTextSummary(result));
        console.info("%c✓ Summary copied to clipboard.", "color:#6DD58C;");
      }
      break;
    }
  }
}

export default defineContentScript({
  matches: ["*://*.youtube.com/*"],
  main() {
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
    observeYouTubeThreeDotMenu(getCachedVideoMetadata, triggerAnalysis);

    // 3. Receive commands from DevTools MAIN-world window.ytai bridge (REQ-5.2)
    window.addEventListener("message", (event) => {
      if (event.source !== window || event.data?.source !== "YT_AI_CONSOLE_CMD") return;
      void handleConsoleAction(event.data.action, event.data.index);
    });

    // 4. Receive analysis results or context-menu triggers from Background
    chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
      if (message.type === "ANALYZE_VIDEO") {
        void triggerAnalysis(message.video);
      } else if (message.type === "ANALYSIS_RESULT") {
        latestResult = message.result;
        void renderAnalysisToConsole(message.result);
      } else if (message.type === "ANALYSIS_ERROR") {
        console.error(`[YT-AI] Analysis failed for "${message.video.title}":`, message.error);
      }
    });
  },
});
