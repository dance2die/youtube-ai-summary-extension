import { afterEach, describe, expect, it, mock } from "bun:test";
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SESSION_QUEUE_STORAGE_KEY } from "../../shared/queue-store";
import type {
  AnalysisResult,
  FallbackInfo,
  QueueJob,
  SessionQueueState,
  VideoMetadata,
} from "../../shared/types";
import { SidePanelApp } from "../SidePanelApp";
import { computeRelativeZoomPercent } from "../useTabZoom";

type StorageChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
) => void;

type ZoomChangeListener = (zoomChangeInfo: {
  tabId: number;
  oldZoomFactor: number;
  newZoomFactor: number;
}) => void;

type TabActivatedListener = (activeInfo: {
  tabId: number;
  windowId: number;
}) => void;

type TabUpdatedListener = (
  tabId: number,
  changeInfo: { status?: string; url?: string },
  tab: { id?: number; url?: string; windowId?: number },
) => void;

interface TabsMockOptions {
  activeTabId: number;
  zoomByTab?: Record<number, number>;
  defaultZoomByTab?: Record<number, number>;
  urlByTab?: Record<number, string | undefined>;
  windowId?: number;
  sendMessage?: (
    tabId: number,
    message: unknown,
    options?: { frameId?: number },
  ) => Promise<unknown>;
}

const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
const originalActEnvironment = Object.getOwnPropertyDescriptor(
  globalThis,
  "IS_REACT_ACT_ENVIRONMENT",
);

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let storageListeners: Set<StorageChangeListener> = new Set();
let zoomChangeListeners: Set<ZoomChangeListener> = new Set();
let tabActivatedListeners: Set<TabActivatedListener> = new Set();
let tabUpdatedListeners: Set<TabUpdatedListener> = new Set();
let sentMessages: unknown[] = [];
let tabSentMessages: Array<{
  tabId: number;
  message: unknown;
  options?: { frameId?: number };
}> = [];
let openOptionsPageCalls = 0;

function makeVideo(id: string, title = `Video ${id}`): VideoMetadata {
  return {
    videoId: id,
    title,
    channelName: "Test Channel",
    durationText: "10:00",
    viewCountText: "10K views",
    videoUrl: `https://www.youtube.com/watch?v=${id}`,
    isShorts: false,
  };
}

function makeResult(
  video: VideoMetadata,
  overrides: Partial<AnalysisResult> = {},
): AnalysisResult {
  const defaultFallback: FallbackInfo = {
    summarySource: "builtin-ai",
    verdictSource: "open-jev",
    reasons: [],
  };
  return {
    video,
    intent: "summary",
    outputLang: "en",
    topicTag: "Tech",
    verdict: "CONFIRMED",
    directAnswer: "This video directly explains how local inference works.",
    keyMoments: [
      { seconds: 15, timeLabel: "0:15", text: "Introduces the core benchmark" },
      { seconds: 90, timeLabel: "1:30", text: "Shows the final verdict" },
    ],
    fallback: defaultFallback,
    transcriptSource: "youtube-captions",
    ...overrides,
  };
}

function makeJob(overrides: Partial<QueueJob> & { jobId: string }): QueueJob {
  const video = overrides.video ?? makeVideo(overrides.jobId);
  return {
    video,
    stage: "queued",
    enqueuedAt: 1000,
    ...overrides,
  };
}

function setupChromeMock(
  initialState: SessionQueueState,
  tabsOptions?: TabsMockOptions,
) {
  storageListeners = new Set();
  zoomChangeListeners = new Set();
  tabActivatedListeners = new Set();
  tabUpdatedListeners = new Set();
  sentMessages = [];
  tabSentMessages = [];
  openOptionsPageCalls = 0;

  let currentState = initialState;
  const zoomByTab = { ...(tabsOptions?.zoomByTab ?? {}) };
  const defaultZoomByTab = { ...(tabsOptions?.defaultZoomByTab ?? {}) };
  const urlByTab: Record<number, string | undefined> = {
    ...(tabsOptions?.urlByTab ?? {}),
  };
  const currentWindowId = tabsOptions?.windowId ?? 1;
  let activeTabId = tabsOptions?.activeTabId ?? 1;

  const tabsMock = tabsOptions
    ? {
        query: mock(async () => [
          {
            id: activeTabId,
            url: urlByTab[activeTabId],
            windowId: currentWindowId,
          },
        ]),
        getZoom: mock(async (tabId?: number) => zoomByTab[tabId ?? activeTabId] ?? 1),
        getZoomSettings: mock(async (tabId?: number) => ({
          defaultZoomFactor: defaultZoomByTab[tabId ?? activeTabId] ?? 1,
        })),
        sendMessage: mock(
          async (
            tabId: number,
            message: unknown,
            options?: { frameId?: number },
          ) => {
            tabSentMessages.push({ tabId, message, options });
            if (tabsOptions.sendMessage) {
              return tabsOptions.sendMessage(tabId, message, options);
            }
            return { ok: true };
          },
        ),
        onZoomChange: {
          addListener: mock((listener: ZoomChangeListener) => {
            zoomChangeListeners.add(listener);
          }),
          removeListener: mock((listener: ZoomChangeListener) => {
            zoomChangeListeners.delete(listener);
          }),
        },
        onActivated: {
          addListener: mock((listener: TabActivatedListener) => {
            tabActivatedListeners.add(listener);
          }),
          removeListener: mock((listener: TabActivatedListener) => {
            tabActivatedListeners.delete(listener);
          }),
        },
        onUpdated: {
          addListener: mock((listener: TabUpdatedListener) => {
            tabUpdatedListeners.add(listener);
          }),
          removeListener: mock((listener: TabUpdatedListener) => {
            tabUpdatedListeners.delete(listener);
          }),
        },
      }
    : undefined;

  const chromeMock = {
    storage: {
      session: {
        get: mock(async (key?: string | string[] | Record<string, unknown> | null) => {
          if (key === SESSION_QUEUE_STORAGE_KEY) {
            return { [SESSION_QUEUE_STORAGE_KEY]: currentState };
          }
          return { [SESSION_QUEUE_STORAGE_KEY]: currentState };
        }),
        onChanged: {
          addListener: mock((listener: StorageChangeListener) => {
            storageListeners.add(listener);
          }),
          removeListener: mock((listener: StorageChangeListener) => {
            storageListeners.delete(listener);
          }),
        },
      },
    },
    runtime: {
      sendMessage: mock(async (msg: unknown) => {
        sentMessages.push(msg);
        return { ok: true };
      }),
      openOptionsPage: mock(() => {
        openOptionsPageCalls += 1;
      }),
    },
    ...(tabsMock ? { tabs: tabsMock } : {}),
  };

  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: chromeMock,
  });

  return {
    emitQueueChange(nextState: SessionQueueState) {
      const oldValue = currentState;
      currentState = nextState;
      for (const listener of storageListeners) {
        listener({
          [SESSION_QUEUE_STORAGE_KEY]: { oldValue, newValue: nextState },
        });
      }
    },
    emitZoomChange(tabId: number, newZoomFactor: number) {
      const oldZoomFactor = zoomByTab[tabId] ?? 1;
      zoomByTab[tabId] = newZoomFactor;
      for (const listener of zoomChangeListeners) {
        listener({ tabId, oldZoomFactor, newZoomFactor });
      }
    },
    emitTabActivated(tabId: number, windowId = currentWindowId) {
      if (windowId === currentWindowId) {
        activeTabId = tabId;
      }
      for (const listener of tabActivatedListeners) {
        listener({ tabId, windowId });
      }
    },
    emitTabUpdated(
      tabId: number,
      changeInfo: { status?: string; url?: string },
      tabUrl?: string,
    ) {
      if ("url" in changeInfo) {
        urlByTab[tabId] = changeInfo.url;
      } else if (arguments.length >= 3) {
        urlByTab[tabId] = tabUrl;
      }
      for (const listener of tabUpdatedListeners) {
        listener(tabId, changeInfo, {
          id: tabId,
          url: urlByTab[tabId],
          windowId: currentWindowId,
        });
      }
    },
  };
}

async function renderSidePanel(
  initialState: SessionQueueState,
  tabsOptions?: TabsMockOptions,
) {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const controls = setupChromeMock(initialState, tabsOptions);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<SidePanelApp />);
  });
  return controls;
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
  }
  root = undefined;
  container?.remove();
  container = undefined;
  storageListeners.clear();
  zoomChangeListeners.clear();
  tabActivatedListeners.clear();
  tabUpdatedListeners.clear();
  document.documentElement.style.fontSize = "";
  sentMessages = [];
  tabSentMessages = [];
  openOptionsPageCalls = 0;

  if (originalChrome) {
    Object.defineProperty(globalThis, "chrome", originalChrome);
  } else {
    Reflect.deleteProperty(globalThis, "chrome");
  }
  if (originalActEnvironment) {
    Object.defineProperty(
      globalThis,
      "IS_REACT_ACT_ENVIRONMENT",
      originalActEnvironment,
    );
  } else {
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

describe("SidePanelApp", () => {
  it("sets a device-width viewport in entrypoints/sidepanel/index.html", () => {
    const html = readFileSync(
      new URL("../../../entrypoints/sidepanel/index.html", import.meta.url),
      "utf8",
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(
      doc.querySelector('meta[name="viewport"]')?.getAttribute("content"),
    ).toBe("width=device-width, initial-scale=1");
  });

  it("renders an empty state when no jobs exist", async () => {
    await renderSidePanel({ jobs: [], activeJobId: null });
    expect(container?.textContent).toContain("AI Summaries");
    expect(container?.textContent).toMatch(/no summaries|queue a youtube video/i);
  });

  it("orders the unified Master list FIFO by enqueuedAt ascending", async () => {
    const v1 = makeVideo("vid1", "First Enqueued");
    const v2 = makeVideo("vid2", "Second Enqueued");
    const v3 = makeVideo("vid3", "Third Enqueued");

    await renderSidePanel({
      activeJobId: "job-2",
      jobs: [
        makeJob({ jobId: "job-3", video: v3, stage: "queued", enqueuedAt: 3000 }),
        makeJob({
          jobId: "job-1",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          completedAt: 1500,
          result: makeResult(v1),
        }),
        makeJob({ jobId: "job-2", video: v2, stage: "fetching", enqueuedAt: 2000 }),
      ],
    });

    const items = Array.from(
      container?.querySelectorAll("[data-testid^='job-item-']") ?? [],
    );
    expect(items.map((el) => el.getAttribute("data-testid"))).toEqual([
      "job-item-job-1",
      "job-item-job-2",
      "job-item-job-3",
    ]);
  });

  it("shows live stage text for active/queued jobs with NO delete button", async () => {
    await renderSidePanel({
      activeJobId: "job-fetching",
      jobs: [
        makeJob({
          jobId: "job-queued",
          video: makeVideo("q1", "Queued Video"),
          stage: "queued",
          enqueuedAt: 1000,
        }),
        makeJob({
          jobId: "job-fetching",
          video: makeVideo("f1", "Fetching Video"),
          stage: "fetching",
          enqueuedAt: 2000,
        }),
        makeJob({
          jobId: "job-analyzing",
          video: makeVideo("a1", "Analyzing Video"),
          stage: "analyzing",
          enqueuedAt: 3000,
        }),
      ],
    });

    const queuedEl = container?.querySelector("[data-testid='job-item-job-queued']");
    const fetchingEl = container?.querySelector("[data-testid='job-item-job-fetching']");
    const analyzingEl = container?.querySelector("[data-testid='job-item-job-analyzing']");

    expect(queuedEl?.textContent).toContain("Queued");
    expect(fetchingEl?.textContent).toContain("Fetching captions…");
    expect(analyzingEl?.textContent).toContain("Analyzing…");

    expect(queuedEl?.querySelector("[data-testid^='delete-job-']")).toBeNull();
    expect(fetchingEl?.querySelector("[data-testid^='delete-job-']")).toBeNull();
    expect(analyzingEl?.querySelector("[data-testid^='delete-job-']")).toBeNull();
  });

  it("renders terminal ready/failed cards with non-clickable thumbnail, onError placeholder, verdicts without bait score, fallback badge, failure message, and delete without Detail navigation", async () => {
    const verdicts = [
      "CONFIRMED",
      "EXAGGERATED",
      "MYTH / CLICKBAIT",
      "SPOILER",
    ] as const;

    const readyJobs = verdicts.map((verdict, idx) => {
      const video = makeVideo(`v${idx}`, `Title ${verdict}`);
      return makeJob({
        jobId: `ready-${idx}`,
        video,
        stage: "ready",
        enqueuedAt: 1000 + idx * 100,
        completedAt: 2000 + idx * 100,
        result: makeResult(video, {
          verdict,
          fallback:
            idx === 0
              ? {
                  summarySource: "extractive",
                  verdictSource: "fallback",
                  reasons: ["Built-in AI disabled in settings"],
                }
              : {
                  summarySource: "builtin-ai",
                  verdictSource: "open-jev",
                  reasons: [],
                },
        }),
      });
    });

    const failedVideo = makeVideo("vfail", "Broken Video");
    const failedJob = makeJob({
      jobId: "failed-1",
      video: failedVideo,
      stage: "failed",
      enqueuedAt: 5000,
      completedAt: 5500,
      error: "Transcript fetch timed out",
    });

    await renderSidePanel({
      activeJobId: null,
      jobs: [...readyJobs, failedJob],
    });

    // Verdicts present, no numeric bait score anywhere
    for (const verdict of verdicts) {
      expect(container?.textContent).toContain(verdict);
    }
    expect(container?.textContent).not.toContain("4.9");
    expect(container?.textContent).not.toMatch(/bait\s*score/i);

    // Compact fallback badge on fallback job, not on non-fallback job
    const firstCard = container?.querySelector("[data-testid='job-item-ready-0']");
    const secondCard = container?.querySelector("[data-testid='job-item-ready-1']");
    expect(firstCard?.querySelector("[data-testid='fallback-badge']")).not.toBeNull();
    expect(secondCard?.querySelector("[data-testid='fallback-badge']")).toBeNull();

    // Non-clickable thumbnail using getThumbnailUrl and onError placeholder fallback
    const thumb = firstCard?.querySelector("img") as HTMLImageElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute("src")).toBe("https://i.ytimg.com/vi/v0/mqdefault.jpg");
    expect(thumb?.closest("a")).toBeNull();
    expect(thumb?.closest("button")).toBeNull();

    await act(async () => {
      thumb?.dispatchEvent(new Event("error"));
    });
    expect(firstCard?.querySelector("img")).toBeNull();
    expect(firstCard?.querySelector("[data-testid='thumbnail-placeholder']")).not.toBeNull();

    // Failed card shows failure message and delete button
    const failedCard = container?.querySelector("[data-testid='job-item-failed-1']");
    expect(failedCard?.textContent).toContain("Transcript fetch timed out");
    expect(failedCard?.querySelector("[data-testid='delete-job-failed-1']")).not.toBeNull();

    // Clicking delete button on ready card sends DELETE_JOB without navigating to Detail
    const deleteBtn = firstCard?.querySelector(
      "[data-testid='delete-job-ready-0']",
    ) as HTMLButtonElement | null;
    expect(deleteBtn).not.toBeNull();
    await act(async () => {
      deleteBtn?.click();
    });

    expect(sentMessages).toEqual([{ type: "DELETE_JOB", jobId: "ready-0" }]);
    // Still in Master view (no Back button)
    expect(container?.querySelector("[data-testid='detail-back-button']")).toBeNull();
  });

  it("handles sticky header Clear button and ⚙️ options button", async () => {
    const v1 = makeVideo("v1", "Video 1");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "ready-1",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          result: makeResult(v1),
        }),
      ],
    });

    const clearBtn = container?.querySelector(
      "[data-testid='clear-queue-button']",
    ) as HTMLButtonElement | null;
    const settingsBtn = container?.querySelector(
      "[data-testid='open-options-button']",
    ) as HTMLButtonElement | null;

    expect(clearBtn).not.toBeNull();
    expect(settingsBtn).not.toBeNull();

    await act(async () => {
      clearBtn?.click();
      settingsBtn?.click();
    });

    expect(sentMessages).toEqual([{ type: "CLEAR_SESSION_QUEUE" }]);
    expect(openOptionsPageCalls).toBe(1);
  });

  it("navigates Master -> Detail -> Back and resets to Master if selected job is deleted or cleared", async () => {
    const v1 = makeVideo("v1", "Detail Target Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      completedAt: 1500,
      result: makeResult(v1),
    });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [readyJob],
    });

    // Click ready card -> Detail view
    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    expect(container?.querySelector("[data-testid='detail-view']")).not.toBeNull();
    expect(container?.textContent).toContain("Detail Target Video");

    // Click ← Back -> Master view
    const backBtn = container?.querySelector(
      "[data-testid='detail-back-button']",
    ) as HTMLButtonElement | null;
    expect(backBtn?.textContent).toContain("Back");
    await act(async () => {
      backBtn?.click();
    });

    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();
    expect(container?.querySelector("[data-testid='job-item-ready-1']")).not.toBeNull();

    // Navigate back into Detail, then simulate deletion/clear from storage
    const cardAgain = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      cardAgain?.click();
    });
    expect(container?.querySelector("[data-testid='detail-view']")).not.toBeNull();

    await act(async () => {
      emitQueueChange({ jobs: [], activeJobId: null });
    });

    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();
    expect(container?.textContent).toContain("AI Summaries");
  });

  it("shows a 'YouTube video' placeholder instead of a blank row when the title is unknown", async () => {
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "queued-untitled",
          video: makeVideo("untitled1", ""),
          stage: "queued",
          enqueuedAt: 1000,
        }),
      ],
    });
    const card = container?.querySelector("[data-testid='job-item-queued-untitled']");
    expect(card?.textContent).toContain("YouTube video");
  });

  it("returns from Detail to Master on Alt+ArrowLeft only (ignores plain/modified ArrowLeft)", async () => {
    const v1 = makeVideo("v1", "Keyboard Back Video");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "ready-1",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          completedAt: 1500,
          result: makeResult(v1),
        }),
      ],
    });

    const pressKey = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
        ...init,
      });
      document.dispatchEvent(event);
      return event;
    };
    const isDetailOpen = () =>
      container?.querySelector("[data-testid='detail-view']") !== null;

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });
    expect(isDetailOpen()).toBe(true);

    // Plain ArrowLeft and other modifier combos do nothing
    for (const init of [
      {},
      { altKey: true, shiftKey: true },
      { altKey: true, ctrlKey: true },
      { altKey: true, metaKey: true },
    ]) {
      await act(async () => {
        pressKey(init);
      });
      expect(isDetailOpen()).toBe(true);
    }

    // Alt+ArrowLeft goes back and prevents the default browser action
    let altLeft: KeyboardEvent | undefined;
    await act(async () => {
      altLeft = pressKey({ altKey: true });
    });
    expect(isDetailOpen()).toBe(false);
    expect(altLeft?.defaultPrevented).toBe(true);

    // On Master view, Alt+ArrowLeft is not intercepted
    let masterAltLeft: KeyboardEvent | undefined;
    await act(async () => {
      masterAltLeft = pressKey({ altKey: true });
    });
    expect(masterAltLeft?.defaultPrevented).toBe(false);
    expect(container?.querySelector("[data-testid='job-item-ready-1']")).not.toBeNull();
  });

  it("shows a floating bottom-left Back button in Detail that returns to Master and does not cover the last content", async () => {
    const v1 = makeVideo("v1", "Floating Back Video");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "ready-1",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          completedAt: 1500,
          result: makeResult(v1),
        }),
      ],
    });

    // Not present on Master
    expect(
      container?.querySelector("[data-testid='detail-floating-back-button']"),
    ).toBeNull();

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const floating = container?.querySelector(
      "[data-testid='detail-floating-back-button']",
    ) as HTMLButtonElement | null;
    expect(floating).not.toBeNull();
    expect(floating?.getAttribute("aria-label")).toBe("Back to list");
    expect(floating?.style.position).toBe("fixed");
    expect(floating?.style.bottom).not.toBe("");
    expect(floating?.style.left).not.toBe("");

    // Main content reserves space at the bottom so the button never hides the last line
    const main = container?.querySelector(
      "[data-testid='detail-view'] main",
    ) as HTMLElement | null;
    expect(main?.style.paddingBottom).not.toBe("");

    await act(async () => {
      floating?.click();
    });
    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();
    expect(container?.querySelector("[data-testid='job-item-ready-1']")).not.toBeNull();
  });

  it("renders Detail view elements: background-queue strip only when active/queued, non-clickable thumbnail with onError placeholder, Open on YouTube link, verdict badge without bait score, fallback notice banner, directAnswer, and read-only timeline", async () => {
    const v1 = makeVideo("abc123", "Deep Dive Into Local AI");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      completedAt: 2000,
      result: makeResult(v1, {
        verdict: "EXAGGERATED",
        directAnswer: "The benchmark is real but cherry-picks one workload.",
        fallback: {
          summarySource: "extractive",
          verdictSource: "fallback",
          reasons: [
            "Built-in AI disabled in settings",
            "No captions available — metadata fallback used",
          ],
        },
        keyMoments: [
          { seconds: 10, timeLabel: "0:10", text: "Claims 10x speedup" },
          { seconds: 75, timeLabel: "1:15", text: "Reveals synthetic test setup" },
        ],
      }),
    });

    const activeJob = makeJob({
      jobId: "active-2",
      video: makeVideo("xyz789", "Another Queued Video"),
      stage: "analyzing",
      enqueuedAt: 3000,
    });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: "active-2",
      jobs: [readyJob, activeJob],
    });

    // Open Detail view
    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const detail = container?.querySelector("[data-testid='detail-view']");
    expect(detail).not.toBeNull();

    // Background-queue strip is visible while active/queued jobs exist
    const strip = detail?.querySelector(
      "[data-testid='background-queue-strip']",
    ) as HTMLElement | null;
    expect(strip).not.toBeNull();
    expect(strip?.textContent).toContain("Analyzing…");
    expect(strip?.textContent).toContain("Another Queued Video");

    // Non-clickable thumbnail with onError placeholder
    const thumb = detail?.querySelector("img") as HTMLImageElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute("src")).toBe("https://i.ytimg.com/vi/abc123/mqdefault.jpg");
    expect(thumb?.closest("a")).toBeNull();
    expect(thumb?.closest("button")).toBeNull();

    await act(async () => {
      thumb?.dispatchEvent(new Event("error"));
    });
    expect(detail?.querySelector("img")).toBeNull();
    expect(detail?.querySelector("[data-testid='thumbnail-placeholder']")).not.toBeNull();

    // Plain "Open on YouTube ↗" link
    const ytLink = detail?.querySelector("a") as HTMLAnchorElement | null;
    expect(ytLink).not.toBeNull();
    expect(ytLink?.textContent).toBe("Open on YouTube ↗");
    expect(ytLink?.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc123");
    expect(ytLink?.getAttribute("target")).toBe("_blank");
    expect(ytLink?.getAttribute("rel")).toBe("noopener noreferrer");

    // Verdict badge without numeric bait score
    expect(detail?.textContent).toContain("EXAGGERATED");
    expect(detail?.textContent).not.toContain("4.2");
    expect(detail?.textContent).not.toMatch(/bait\s*score/i);

    // Fallback notice banner translates raw fallback.reasons into user-friendly explanations
    const banner = detail?.querySelector("[data-testid='fallback-banner']");
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toMatch(/turned off in Settings/i);
    expect(banner?.textContent).toMatch(/didn't return captions/i);
    const settingsBtn = banner?.querySelector("[data-testid='fallback-open-settings']");
    expect(settingsBtn).not.toBeNull();

    // Summary body (directAnswer)
    expect(detail?.textContent).toContain(
      "The benchmark is real but cherry-picks one workload.",
    );

    // Read-only (non-clickable) timeline list (keyMoments)
    const timeline = detail?.querySelector("[data-testid='key-moments-list']");
    expect(timeline).not.toBeNull();
    expect(timeline?.textContent).toContain("0:10");
    expect(timeline?.textContent).toContain("Claims 10x speedup");
    expect(timeline?.textContent).toContain("1:15");
    expect(timeline?.textContent).toContain("Reveals synthetic test setup");
    expect(timeline?.querySelectorAll("a").length).toBe(0);
    expect(timeline?.querySelectorAll("button").length).toBe(0);

    // Clicking background-queue strip navigates back to Master
    await act(async () => {
      strip?.click();
    });
    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();

    // Re-enter Detail and finish background job -> strip becomes hidden when idle
    const cardAgain = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      cardAgain?.click();
    });
    expect(
      container?.querySelector("[data-testid='background-queue-strip']"),
    ).not.toBeNull();

    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [readyJob] });
    });
    expect(
      container?.querySelector("[data-testid='background-queue-strip']"),
    ).toBeNull();
  });

  it("normalizes and clamps tab zoom relative to defaultZoomFactor in computeRelativeZoomPercent", () => {
    expect(computeRelativeZoomPercent(1.25, 1.25)).toBe("100%");
    expect(computeRelativeZoomPercent(1.5, 1.0)).toBe("150%");
    expect(computeRelativeZoomPercent(1.5)).toBe("150%");
    expect(computeRelativeZoomPercent(1.5, 0)).toBe("150%");
    expect(computeRelativeZoomPercent(0.5, 1.0)).toBe("75%");
    expect(computeRelativeZoomPercent(3.0, 1.0)).toBe("200%");
  });

  it("syncs documentElement fontSize with active tab zoom, updates on zoom/tab changes, and cleans up on unmount", async () => {
    const controls = await renderSidePanel(
      { jobs: [], activeJobId: null },
      {
        activeTabId: 10,
        zoomByTab: { 10: 1.5, 20: 1.8 },
        defaultZoomByTab: { 10: 1.0, 20: 1.2 },
      },
    );

    expect(document.documentElement.style.fontSize).toBe("150%");

    // Zoom change on a different tab should be ignored
    await act(async () => {
      controls.emitZoomChange(99, 2.0);
    });
    expect(document.documentElement.style.fontSize).toBe("150%");

    // Zoom change on the active tab updates root fontSize
    await act(async () => {
      controls.emitZoomChange(10, 1.25);
    });
    expect(document.documentElement.style.fontSize).toBe("125%");

    // Switching to another tab re-syncs relative zoom (1.8 / 1.2 = 1.5 -> 150%)
    await act(async () => {
      controls.emitTabActivated(20);
    });
    expect(document.documentElement.style.fontSize).toBe("150%");

    // Unmount removes listeners and resets root fontSize
    await act(async () => {
      root?.unmount();
    });
    root = undefined;
    expect(zoomChangeListeners.size).toBe(0);
    expect(tabActivatedListeners.size).toBe(0);
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("uses rem units for all inline fontSize declarations in Master and Detail views", async () => {
    const v1 = makeVideo("v1", "Ready Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1, {
        fallback: {
          summarySource: "extractive",
          verdictSource: "fallback",
          reasons: ["Fallback reason"],
        },
      }),
    });
    const pendingJob = makeJob({
      jobId: "pending-1",
      video: makeVideo("v2", "Pending Video"),
      stage: "fetching",
      enqueuedAt: 2000,
    });
    const failedJob = makeJob({
      jobId: "failed-1",
      video: makeVideo("v3", "Failed Video"),
      stage: "failed",
      enqueuedAt: 3000,
      error: "Captions unavailable",
    });

    await renderSidePanel({
      activeJobId: "pending-1",
      jobs: [readyJob, pendingJob, failedJob],
    });

    const assertAllInlineFontSizesUseRem = () => {
      const elementsWithFontSize = Array.from(
        container?.querySelectorAll("*") ?? [],
      ).filter((el): el is HTMLElement => (el as HTMLElement).style.fontSize !== "");
      expect(elementsWithFontSize.length).toBeGreaterThan(0);
      for (const el of elementsWithFontSize) {
        expect(el.style.fontSize.endsWith("rem")).toBe(true);
        expect(el.style.fontSize.endsWith("px")).toBe(false);
      }
    };

    // Master view
    assertAllInlineFontSizesUseRem();

    // Detail view
    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });
    expect(container?.querySelector("[data-testid='detail-view']")).not.toBeNull();
    assertAllInlineFontSizesUseRem();
  });

  it("renders DetailView header and background-queue-strip inside a shared sticky wrapper without hardcoded top: 47", async () => {
    const v1 = makeVideo("v1", "Ready Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });
    const pendingJob = makeJob({
      jobId: "pending-1",
      video: makeVideo("v2", "Pending Video"),
      stage: "analyzing",
      enqueuedAt: 2000,
    });

    await renderSidePanel({
      activeJobId: "pending-1",
      jobs: [readyJob, pendingJob],
    });

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const detail = container?.querySelector("[data-testid='detail-view']");
    const header = detail?.querySelector("header") as HTMLElement | null;
    const strip = detail?.querySelector(
      "[data-testid='background-queue-strip']",
    ) as HTMLElement | null;

    expect(header).not.toBeNull();
    expect(strip).not.toBeNull();
    expect(header?.parentElement).toBe(strip?.parentElement);

    const stickyWrapper = header?.parentElement as HTMLElement | null;
    expect(stickyWrapper?.style.position).toBe("sticky");
    expect(stickyWrapper?.style.top).toMatch(/^0(px)?$/);
    expect(strip?.style.position).not.toBe("sticky");
    expect(strip?.style.top).not.toBe("47px");
  });

  it("places 'Add to queue' directly above 'Open on YouTube ↗' in a right-aligned column and enables it on www.youtube.com", async () => {
    const v1 = makeVideo("vid-queue-1", "Queue Placement Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });

    await renderSidePanel(
      { activeJobId: null, jobs: [readyJob] },
      {
        activeTabId: 10,
        urlByTab: { 10: "https://www.youtube.com/" },
      },
    );

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const detail = container?.querySelector("[data-testid='detail-view']");
    const queueBtn = detail?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    const ytLink = detail?.querySelector("a") as HTMLAnchorElement | null;

    expect(queueBtn).not.toBeNull();
    expect(ytLink).not.toBeNull();
    expect(queueBtn?.textContent).toBe("Add to queue");
    expect(queueBtn?.disabled).toBe(false);
    expect(queueBtn?.getAttribute("aria-busy")).toBe("false");
    expect(queueBtn?.getAttribute("title")).toBe("Add to YouTube watch queue");

    const actionColumn = queueBtn?.parentElement as HTMLElement | null;
    expect(actionColumn).not.toBeNull();
    expect(actionColumn).toBe(ytLink?.parentElement ?? null);
    expect(actionColumn?.style.flexDirection).toBe("column");
    expect(actionColumn?.style.alignItems).toBe("flex-end");
    expect(actionColumn?.style.marginLeft).toBe("auto");
    expect(actionColumn?.children[0]).toBe(queueBtn ?? undefined);
    expect(actionColumn?.children[1]).toBe(ytLink ?? undefined);
  });

  it("gates 'Add to queue' by active desktop YouTube tab and reacts to onActivated and onUpdated", async () => {
    const v1 = makeVideo("vid-gate", "Tab Gating Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });

    const controls = await renderSidePanel(
      { activeJobId: null, jobs: [readyJob] },
      {
        activeTabId: 10,
        windowId: 1,
        urlByTab: {
          10: "https://studio.youtube.com/channel/UC123",
          20: "https://www.youtube.com/watch?v=abc123",
          30: undefined,
        },
      },
    );

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const getQueueBtn = () =>
      container?.querySelector(
        "[data-testid='add-to-youtube-queue-button']",
      ) as HTMLButtonElement | null;

    // Excluded subdomain (studio.youtube.com) -> disabled with tooltip
    expect(getQueueBtn()?.disabled).toBe(true);
    expect(getQueueBtn()?.getAttribute("title")).toBe(
      "Switch to a YouTube tab to add to queue",
    );

    // Switch to www.youtube.com tab -> immediately enabled
    await act(async () => {
      controls.emitTabActivated(20, 1);
    });
    expect(getQueueBtn()?.disabled).toBe(false);
    expect(getQueueBtn()?.getAttribute("title")).toBe(
      "Add to YouTube watch queue",
    );

    // Tab activation in another window is ignored
    await act(async () => {
      controls.emitTabActivated(30, 999);
    });
    expect(getQueueBtn()?.disabled).toBe(false);

    // Navigating away from YouTube -> status: "loading" with undefined url immediately disables
    await act(async () => {
      controls.emitTabUpdated(20, { status: "loading" }, undefined);
    });
    expect(getQueueBtn()?.disabled).toBe(true);
    expect(getQueueBtn()?.getAttribute("title")).toBe(
      "Switch to a YouTube tab to add to queue",
    );

    // Navigating back to youtube.com re-enables
    await act(async () => {
      controls.emitTabUpdated(20, {
        status: "loading",
        url: "https://youtube.com/results?search_query=ai",
      });
    });
    expect(getQueueBtn()?.disabled).toBe(false);

    // Unmount cleans up tab listeners
    await act(async () => {
      root?.unmount();
    });
    root = undefined;
    expect(tabActivatedListeners.size).toBe(0);
    expect(tabUpdatedListeners.size).toBe(0);
  });

  it("transitions 'Add to queue' -> 'Adding…' -> 'Added ✓' -> 'Add to queue' and cancels reset timer on re-click", async () => {
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const pendingTimers = new Map<number, { fn: () => void; delay: number }>();
    let nextTimerId = 1000;

    globalThis.setTimeout = ((fn: TimerHandler, delay?: number) => {
      const id = nextTimerId++;
      if (typeof fn === "function") {
        pendingTimers.set(id, { fn: fn as () => void, delay: delay ?? 0 });
      }
      return id as unknown as ReturnType<typeof setTimeout>;
    }) as unknown as typeof setTimeout;
    globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => {
      pendingTimers.delete(id as unknown as number);
    }) as typeof clearTimeout;

    try {
      const resolvers: Array<(res: unknown) => void> = [];
      const v1 = makeVideo("vid-flow", "Flow Video");
      const readyJob = makeJob({
        jobId: "ready-1",
        video: v1,
        stage: "ready",
        enqueuedAt: 1000,
        result: makeResult(v1),
      });

      await renderSidePanel(
        { activeJobId: null, jobs: [readyJob] },
        {
          activeTabId: 42,
          urlByTab: { 42: "https://www.youtube.com/" },
          sendMessage: () =>
            new Promise((resolve) => {
              resolvers.push(resolve);
            }),
        },
      );

      const card = container?.querySelector(
        "[data-testid='job-item-ready-1']",
      ) as HTMLElement | null;
      await act(async () => {
        card?.click();
      });

      const getQueueBtn = () =>
        container?.querySelector(
          "[data-testid='add-to-youtube-queue-button']",
        ) as HTMLButtonElement | null;

      // 1st click -> Adding…
      await act(async () => {
        getQueueBtn()?.click();
      });
      expect(getQueueBtn()?.textContent).toBe("Adding…");
      expect(getQueueBtn()?.disabled).toBe(true);
      expect(getQueueBtn()?.getAttribute("aria-busy")).toBe("true");
      expect(tabSentMessages).toEqual([
        {
          tabId: 42,
          message: { type: "ADD_TO_YOUTUBE_QUEUE", videoId: "vid-flow" },
          options: { frameId: 0 },
        },
      ]);

      // Resolve 1st click -> Added ✓ and schedules 2000ms reset timer
      await act(async () => {
        resolvers.shift()?.({ ok: true });
      });
      expect(getQueueBtn()?.textContent).toBe("Added ✓");
      expect(getQueueBtn()?.disabled).toBe(false);
      expect(getQueueBtn()?.getAttribute("aria-busy")).toBe("false");
      const firstTimerEntry = Array.from(pendingTimers.entries()).find(
        ([, t]) => t.delay === 2000,
      );
      expect(firstTimerEntry).toBeDefined();

      // Re-click during "Added ✓" cancels the prior 2000ms timer and enters "Adding…"
      await act(async () => {
        getQueueBtn()?.click();
      });
      expect(pendingTimers.has(firstTimerEntry![0])).toBe(false);
      expect(getQueueBtn()?.textContent).toBe("Adding…");
      expect(getQueueBtn()?.disabled).toBe(true);

      // Resolve 2nd click -> Added ✓, then firing the 2000ms timer resets to "Add to queue"
      await act(async () => {
        resolvers.shift()?.({ ok: true });
      });
      expect(getQueueBtn()?.textContent).toBe("Added ✓");
      const secondTimerEntry = Array.from(pendingTimers.entries()).find(
        ([, t]) => t.delay === 2000,
      );
      expect(secondTimerEntry).toBeDefined();

      await act(async () => {
        secondTimerEntry![1].fn();
      });
      expect(getQueueBtn()?.textContent).toBe("Add to queue");
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  it("allows adding YouTube Shorts summaries to the Watch Queue by videoId", async () => {
    const shortVideo: VideoMetadata = {
      ...makeVideo("shortXYZ99", "Quick Short"),
      videoUrl: "https://www.youtube.com/shorts/shortXYZ99",
      isShorts: true,
    };
    const readyJob = makeJob({
      jobId: "ready-short",
      video: shortVideo,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(shortVideo),
    });

    await renderSidePanel(
      { activeJobId: null, jobs: [readyJob] },
      {
        activeTabId: 7,
        urlByTab: { 7: "https://www.youtube.com/" },
        sendMessage: async () => ({ ok: true }),
      },
    );

    const card = container?.querySelector(
      "[data-testid='job-item-ready-short']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const queueBtn = container?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    expect(queueBtn?.disabled).toBe(false);

    await act(async () => {
      queueBtn?.click();
    });

    expect(tabSentMessages).toEqual([
      {
        tabId: 7,
        message: { type: "ADD_TO_YOUTUBE_QUEUE", videoId: "shortXYZ99" },
        options: { frameId: 0 },
      },
    ]);
    expect(queueBtn?.textContent).toBe("Added ✓");
  });

  it("shows inline alert errors on orphaned content script, malformed response, and bridge failure", async () => {
    let behavior: "throw" | "malformed" | "error" | "ok" = "throw";
    const v1 = makeVideo("vid-err", "Error Recovery Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });

    await renderSidePanel(
      { activeJobId: null, jobs: [readyJob] },
      {
        activeTabId: 12,
        urlByTab: { 12: "https://www.youtube.com/watch?v=other" },
        sendMessage: async () => {
          if (behavior === "throw") {
            throw new Error(
              "Could not establish connection. Receiving end does not exist.",
            );
          }
          if (behavior === "malformed") {
            return undefined;
          }
          if (behavior === "error") {
            return { ok: false, error: "YouTube page is not ready. Try again." };
          }
          return { ok: true };
        },
      },
    );

    const card = container?.querySelector(
      "[data-testid='job-item-ready-1']",
    ) as HTMLElement | null;
    await act(async () => {
      card?.click();
    });

    const getQueueBtn = () =>
      container?.querySelector(
        "[data-testid='add-to-youtube-queue-button']",
      ) as HTMLButtonElement | null;
    const getErrorEl = () =>
      container?.querySelector(
        "[data-testid='add-to-queue-error']",
      ) as HTMLElement | null;

    // 1. Orphaned content script
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getQueueBtn()?.textContent).toBe("Add to queue");
    expect(getQueueBtn()?.disabled).toBe(false);
    expect(getErrorEl()?.getAttribute("role")).toBe("alert");
    expect(getErrorEl()?.textContent).toBe(
      "YouTube tab isn't ready — reload it and try again.",
    );

    // 2. Malformed / undefined response
    behavior = "malformed";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getErrorEl()?.textContent).toBe(
      "Could not add video to YouTube queue.",
    );

    // 3. Explicit error payload from bridge
    behavior = "error";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getErrorEl()?.textContent).toBe(
      "YouTube page is not ready. Try again.",
    );

    // 4. Retry succeeds and clears error
    behavior = "ok";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getQueueBtn()?.textContent).toBe("Added ✓");
    expect(getErrorEl()).toBeNull();
  });

  it("resets queue action state and ignores stale in-flight resolutions when switching summaries", async () => {
    let resolveFirst: ((res: unknown) => void) | undefined;
    const v1 = makeVideo("vid-one", "Summary One");
    const v2 = makeVideo("vid-two", "Summary Two");

    await renderSidePanel(
      {
        activeJobId: null,
        jobs: [
          makeJob({
            jobId: "ready-1",
            video: v1,
            stage: "ready",
            enqueuedAt: 1000,
            result: makeResult(v1),
          }),
          makeJob({
            jobId: "ready-2",
            video: v2,
            stage: "ready",
            enqueuedAt: 2000,
            result: makeResult(v2),
          }),
        ],
      },
      {
        activeTabId: 5,
        urlByTab: { 5: "https://www.youtube.com/" },
        sendMessage: () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      },
    );

    // Open summary 1 and start an in-flight add-to-queue request
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='job-item-ready-1']",
        ) as HTMLElement | null
      )?.click();
    });
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='add-to-youtube-queue-button']",
        ) as HTMLButtonElement | null
      )?.click();
    });
    expect(
      container?.querySelector("[data-testid='add-to-youtube-queue-button']")
        ?.textContent,
    ).toBe("Adding…");

    // Navigate back and open summary 2
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='detail-back-button']",
        ) as HTMLButtonElement | null
      )?.click();
    });
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='job-item-ready-2']",
        ) as HTMLElement | null
      )?.click();
    });

    const btnOnTwo = container?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    expect(btnOnTwo?.textContent).toBe("Add to queue");
    expect(btnOnTwo?.disabled).toBe(false);

    // Resolving summary 1's stale request must not mutate summary 2's UI
    await act(async () => {
      resolveFirst?.({ ok: false, error: "Stale failure" });
    });
    expect(btnOnTwo?.textContent).toBe("Add to queue");
    expect(
      container?.querySelector("[data-testid='add-to-queue-error']"),
    ).toBeNull();
  });

  it("renders extension icon next to 'Local AI Summaries', uses inline SVG for Settings, and disables Clear when queue is empty", async () => {
    await renderSidePanel({ jobs: [], activeJobId: null });

    const header = container?.querySelector("header");
    expect(header?.textContent).toContain("Local AI Summaries");

    const icon = header?.querySelector('img[src="/icon/32.png"]') as HTMLImageElement | null;
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("alt")).toBe("");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.getAttribute("width")).toBe("18");
    expect(icon?.getAttribute("height")).toBe("18");

    const settingsBtn = header?.querySelector(
      "[data-testid='open-options-button']",
    ) as HTMLButtonElement | null;
    expect(settingsBtn).not.toBeNull();
    expect(settingsBtn?.getAttribute("aria-label")).toBe("Settings");
    expect(settingsBtn?.textContent).not.toContain("⚙️");
    expect(settingsBtn?.querySelector("svg")).not.toBeNull();

    const clearBtn = header?.querySelector(
      "[data-testid='clear-queue-button']",
    ) as HTMLButtonElement | null;
    expect(clearBtn).not.toBeNull();
    expect(clearBtn?.disabled).toBe(true);
  });

  it("renders pending job cards with 96x54 thumbnail and pulsing status dot without static bullet", async () => {
    await renderSidePanel({
      activeJobId: "job-fetching",
      jobs: [
        makeJob({
          jobId: "job-fetching",
          video: makeVideo("pend123", "Pending Polish Video"),
          stage: "fetching",
          enqueuedAt: 1000,
        }),
      ],
    });

    const card = container?.querySelector("[data-testid='job-item-job-fetching']");
    expect(card).not.toBeNull();

    const thumb = card?.querySelector("img") as HTMLImageElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute("src")).toBe("https://i.ytimg.com/vi/pend123/mqdefault.jpg");
    expect(thumb?.style.width).toBe("96px");
    expect(thumb?.style.height).toBe("54px");

    const pulseDot = card?.querySelector(".ytai-pulse-dot");
    expect(pulseDot).not.toBeNull();
    expect(pulseDot?.getAttribute("aria-hidden")).toBe("true");
    expect(card?.textContent).not.toContain("●");
    expect(card?.textContent).toContain("Fetching captions…");
  });

  it("makes ready job cards keyboard-accessible with role='button', tabIndex=0, Enter/Space activation, and isolates delete clicks", async () => {
    const v1 = makeVideo("kbd1", "Keyboard Ready Video");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "ready-kbd",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          completedAt: 1500,
          result: makeResult(v1),
        }),
      ],
    });

    const getCard = () =>
      container?.querySelector("[data-testid='job-item-ready-kbd']") as HTMLElement | null;

    expect(getCard()?.getAttribute("role")).toBe("button");
    expect(getCard()?.getAttribute("tabindex")).toBe("0");

    // Enter activates selection -> Detail view
    await act(async () => {
      getCard()?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });
    expect(container?.querySelector("[data-testid='detail-view']")).not.toBeNull();

    // Return to Master
    await act(async () => {
      (
        container?.querySelector("[data-testid='detail-back-button']") as HTMLButtonElement | null
      )?.click();
    });
    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();

    // Space activates selection and calls preventDefault()
    let spaceEvent: KeyboardEvent | undefined;
    await act(async () => {
      spaceEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
      getCard()?.dispatchEvent(spaceEvent);
    });
    expect(spaceEvent?.defaultPrevented).toBe(true);
    expect(container?.querySelector("[data-testid='detail-view']")).not.toBeNull();
  });

  it("uses inline SVG icons instead of raw emojis in DetailView Settings button and background queue strip", async () => {
    const v1 = makeVideo("det1", "Detail SVG Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      completedAt: 1500,
      result: makeResult(v1),
    });
    const pendingJob = makeJob({
      jobId: "pending-2",
      video: makeVideo("pend2", "Queued Background Video"),
      stage: "analyzing",
      enqueuedAt: 2000,
    });

    await renderSidePanel({
      activeJobId: "pending-2",
      jobs: [readyJob, pendingJob],
    });

    await act(async () => {
      (
        container?.querySelector("[data-testid='job-item-ready-1']") as HTMLElement | null
      )?.click();
    });

    const detail = container?.querySelector("[data-testid='detail-view']");
    expect(detail).not.toBeNull();

    const settingsBtn = detail?.querySelector("[data-testid='open-options-button']");
    expect(settingsBtn?.textContent).not.toContain("⚙️");
    expect(settingsBtn?.querySelector("svg")).not.toBeNull();

    const strip = detail?.querySelector("[data-testid='background-queue-strip']");
    expect(strip?.textContent).not.toContain("⏳");
    expect(strip?.querySelector("svg")).not.toBeNull();
  });

  it("defines pulsing dot animation and reduced-motion rules in sidepanel.css", () => {
    const css = readFileSync(new URL("../sidepanel.css", import.meta.url), "utf8");
    expect(css).toContain(".ytai-pulse-dot");
    expect(css).toContain("@keyframes");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(":focus-visible");
  });
});
