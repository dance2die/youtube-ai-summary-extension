import { classifyVideo } from "../src/shared/classifier";
import {
  SESSION_QUEUE_STORAGE_KEY,
  activateJob,
  clearSessionQueue,
  completeJob,
  deleteTerminalJob,
  enqueueJob,
  failJob,
  getNextQueuedJob,
  getPendingCount,
  getSessionQueue,
  markJobStage,
  trimTerminalJobs,
} from "../src/shared/queue-store";
import {
  SETTINGS_STORAGE_KEY,
  clampMaxSavedSummaries,
  getSettings,
} from "../src/shared/storage";
import type {
  EnqueueStatus,
  ExtensionMessage,
  ExtensionSettings,
  PrefetchedYouTubeVideoData,
  QueueJob,
  SessionQueueState,
  VideoMetadata,
} from "../src/shared/types";
import { ensureYouTubeInnertubeHeaderRule } from "../src/shared/youtube-dnr";
import { extractVideoIdFromUrl } from "../src/shared/youtube-url";

const MENU_ID = "yt-ai-insight-context-item";
const DEFAULT_JOB_TIMEOUT_MS = 120_000;

export interface BackgroundOptions {
  jobTimeoutMs?: number;
}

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

async function setOpenPanelOnActionClick(): Promise<void> {
  try {
    await chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true });
  } catch {
    // Ignore if browser version does not support setPanelBehavior
  }
}

export function formatContextMenuTitle(menuLabel: string): string {
  return `🤖 ${menuLabel} (&X)`;
}

function createContextMenuIdempotently(): void {
  if (!chrome.contextMenus) return;
  const createItem = () => {
    chrome.contextMenus.create(
      {
        id: MENU_ID,
        title: formatContextMenuTitle("AI: Summary"),
        contexts: ["all"],
        documentUrlPatterns: ["*://*.youtube.com/*"],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
  };

  if (typeof chrome.contextMenus.removeAll === "function") {
    chrome.contextMenus.removeAll(createItem);
  } else {
    createItem();
  }
}

const BADGE_BG_COLOR = "#1E1F22";
const BADGE_TEXT_COLOR = "#FFFFFF";

async function syncBadge(state: SessionQueueState): Promise<void> {
  const pending = getPendingCount(state);
  const text = pending > 0 ? String(pending) : "";
  try {
    await chrome.action?.setBadgeText?.({ text });
    await chrome.action?.setBadgeBackgroundColor?.({ color: BADGE_BG_COLOR });
    await chrome.action?.setBadgeTextColor?.({ color: BADGE_TEXT_COLOR });
  } catch {
    // Ignore badge errors in headless/unsupported contexts
  }
}

export function registerBackgroundListeners(options?: BackgroundOptions): void {
  const jobTimeoutMs = options?.jobTimeoutMs ?? DEFAULT_JOB_TIMEOUT_MS;

  let lastContextVideo: VideoMetadata | null = null;
  let isOffscreenRunning = false;
  let writeChain: Promise<unknown> = Promise.resolve();

  function enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const next = writeChain.then(fn, fn);
    writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async function prefetchTranscriptFromYouTubeTab(
    video: VideoMetadata,
  ): Promise<PrefetchedYouTubeVideoData | undefined> {
    if (typeof chrome.tabs?.query !== "function" || typeof chrome.tabs?.sendMessage !== "function") {
      return undefined;
    }
    try {
      const tabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
      if (!Array.isArray(tabs) || tabs.length === 0) return undefined;

      // Prefer an active YouTube tab, then fall back to any open YouTube tab
      const orderedTabs = [...tabs].sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
      const { outputLang } = classifyVideo(video.title, video.isShorts);

      for (const tab of orderedTabs) {
        if (typeof tab.id !== "number") continue;
        try {
          const resp = (await chrome.tabs.sendMessage(tab.id, {
            type: "FETCH_YOUTUBE_TRANSCRIPT",
            videoId: video.videoId,
            preferredLang: outputLang,
          } satisfies ExtensionMessage)) as PrefetchedYouTubeVideoData | undefined;
          if (resp && Array.isArray(resp.segments) && resp.segments.length > 0) {
            return resp;
          }
        } catch {
          // Tab may not have content script loaded; try next YouTube tab
        }
      }
    } catch {
      // Non-fatal: fall back to offscreen fetching
    }
    return undefined;
  }

  async function runSingleJob(job: QueueJob): Promise<void> {
    let timedOut = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    try {
      await ensureOffscreenDocument();
      const settings = await getSettings();
      const prefetchedVideoData = await prefetchTranscriptFromYouTubeTab(job.video);

      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          timedOut = true;
          reject(new Error("Analysis timed out"));
        }, jobTimeoutMs);
      });

      const response = (await Promise.race([
        chrome.runtime.sendMessage({
          type: "RUN_OFFSCREEN_ANALYSIS",
          jobId: job.jobId,
          video: job.video,
          settings,
          ...(prefetchedVideoData ? { prefetchedVideoData } : {}),
        } satisfies ExtensionMessage) as Promise<ExtensionMessage | undefined>,
        timeoutPromise,
      ])) as ExtensionMessage | undefined;

      if (response?.type === "ANALYSIS_RESULT") {
        await enqueueWrite(async () => {
          const state = await completeJob(job.jobId, response.result, settings.maxSavedSummaries);
          await syncBadge(state);
        });
      } else {
        const errorMsg =
          response?.type === "ANALYSIS_ERROR"
            ? response.error
            : "Offscreen worker returned an unexpected response";
        await enqueueWrite(async () => {
          const state = await failJob(job.jobId, errorMsg, settings.maxSavedSummaries);
          await syncBadge(state);
        });
      }
    } catch (err) {
      if (timedOut) {
        try {
          await chrome.offscreen?.closeDocument?.();
        } catch {
          // Ignore close errors if document already closed
        }
      }
      const settings = await getSettings();
      const errorMsg = err instanceof Error ? err.message : String(err);
      await enqueueWrite(async () => {
        const state = await failJob(job.jobId, errorMsg, settings.maxSavedSummaries);
        await syncBadge(state);
      });
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
      isOffscreenRunning = false;
      void scheduleNextJob();
    }
  }

  async function scheduleNextJob(): Promise<void> {
    if (isOffscreenRunning) return;

    const jobToRun = await enqueueWrite(async () => {
      if (isOffscreenRunning) return null;
      const state = await getSessionQueue();
      if (state.activeJobId !== null) {
        await syncBadge(state);
        return null;
      }

      const next = getNextQueuedJob(state);
      if (!next) {
        await syncBadge(state);
        return null;
      }

      const activated = await activateJob(next.jobId);
      await syncBadge(activated);
      isOffscreenRunning = true;
      return next;
    });

    if (jobToRun) {
      void runSingleJob(jobToRun);
    }
  }

  async function reconcileOnStartup(): Promise<void> {
    await enqueueWrite(async () => {
      let state = await getSessionQueue();
      if (state.activeJobId !== null && !isOffscreenRunning) {
        const settings = await getSettings();
        state = await failJob(
          state.activeJobId,
          "Interrupted by browser or worker restart",
          settings.maxSavedSummaries,
        );
      }
      await syncBadge(state);
    });
    void scheduleNextJob();
  }

  /**
   * Asks the content script in the clicked tab/frame for the card's real metadata.
   * Returns null if the page can't answer (e.g. orphaned content script after an
   * extension reload) or answers for a different video.
   */
  async function requestVideoMetadataFromTab(
    tab: chrome.tabs.Tab | undefined,
    frameId: number | undefined,
    videoId: string,
  ): Promise<VideoMetadata | null> {
    if (tab?.id === undefined || !chrome.tabs?.sendMessage) return null;
    try {
      const response = (await chrome.tabs.sendMessage(
        tab.id,
        { type: "GET_VIDEO_METADATA", videoId } satisfies ExtensionMessage,
        frameId !== undefined ? { frameId } : undefined,
      )) as { video?: VideoMetadata | null } | undefined;
      const video = response?.video;
      if (video?.videoId === videoId && video.title?.trim()) return video;
    } catch {
      // No receiver in the tab (content script missing or orphaned)
    }
    return null;
  }

  async function resolveContextMenuVideo(
    info: chrome.contextMenus.OnClickData,
    tab: chrome.tabs.Tab | undefined,
  ): Promise<VideoMetadata | null> {
    if (info.linkUrl) {
      const parsed = extractVideoIdFromUrl(info.linkUrl);
      if (parsed) {
        if (lastContextVideo?.videoId === parsed.videoId) {
          return lastContextVideo;
        }
        const fromPage = await requestVideoMetadataFromTab(tab, info.frameId, parsed.videoId);
        if (fromPage) return fromPage;
        // Title unknown: leave it empty (never use the URL). The offscreen
        // pipeline fills it in from YouTube's player response.
        return {
          videoId: parsed.videoId,
          title: "",
          channelName: "",
          durationText: "",
          viewCountText: "",
          videoUrl: parsed.canonicalUrl,
          isShorts: info.linkUrl.includes("/shorts/") || parsed.isShorts,
        };
      }
    }
    return lastContextVideo;
  }

  chrome.runtime.onInstalled.addListener(() => {
    void setOpenPanelOnActionClick();
    createContextMenuIdempotently();
  });

  chrome.runtime.onStartup?.addListener(() => {
    void setOpenPanelOnActionClick();
    void reconcileOnStartup();
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "UPDATE_CONTEXT_MENU") {
      lastContextVideo = message.video;
      const { menuLabel } = classifyVideo(message.video.title, message.video.isShorts);
      chrome.contextMenus
        .update(MENU_ID, { title: formatContextMenuTitle(menuLabel) })
        .catch(() => {});
      return;
    }

    if (message.type === "ENQUEUE_VIDEO") {
      void enqueueWrite(async () => {
        const result = await enqueueJob(message.video);
        await syncBadge(result.state);
        return result.status;
      })
        .then((status: EnqueueStatus) => {
          sendResponse({ status });
          void scheduleNextJob();
        })
        .catch((err) => {
          sendResponse({
            error: err instanceof Error ? err.message : "Could not enqueue video",
          });
        });
      return true;
    }

    if (message.type === "ANALYSIS_PROGRESS") {
      void enqueueWrite(() => markJobStage(message.jobId, message.stage));
      return;
    }

    if (message.type === "DELETE_JOB") {
      void enqueueWrite(async () => {
        const state = await deleteTerminalJob(message.jobId);
        await syncBadge(state);
      });
      return;
    }

    if (message.type === "CLEAR_SESSION_QUEUE" || message.type === "RESET_SESSION_QUEUE") {
      void enqueueWrite(async () => {
        const state = await clearSessionQueue();
        await syncBadge(state);
      });
      return;
    }
  });

  chrome.contextMenus?.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== MENU_ID) return;
    void resolveContextMenuVideo(info, tab).then((video) => {
      if (!video) return;
      return enqueueWrite(async () => {
        const result = await enqueueJob(video);
        await syncBadge(result.state);
        return result.status;
      }).then((status) => {
        void scheduleNextJob();
        if (tab?.id !== undefined) {
          chrome.tabs
            .sendMessage(tab.id, {
              type: "QUEUE_TOAST",
              status,
              title: video.title,
            } satisfies ExtensionMessage)
            .catch(() => {});
        }
      });
    });
  });

  chrome.storage?.sync?.onChanged?.addListener((changes) => {
    const settingsChange = changes[SETTINGS_STORAGE_KEY];
    if (!settingsChange) return;
    const nextSettings = settingsChange.newValue as Partial<ExtensionSettings> | undefined;
    const maxSavedSummaries = clampMaxSavedSummaries(nextSettings?.maxSavedSummaries);

    void enqueueWrite(async () => {
      const current = await getSessionQueue();
      const trimmed = trimTerminalJobs(current, maxSavedSummaries);
      if (trimmed.jobs.length !== current.jobs.length && chrome.storage?.session) {
        await chrome.storage.session.set({ [SESSION_QUEUE_STORAGE_KEY]: trimmed });
        await syncBadge(trimmed);
      }
    });
  });

  void ensureYouTubeInnertubeHeaderRule();
  void setOpenPanelOnActionClick();
  void reconcileOnStartup();
}

export default defineBackground(() => {
  registerBackgroundListeners();
});
