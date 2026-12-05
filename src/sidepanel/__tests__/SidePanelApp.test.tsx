import { afterEach, describe, expect, it, mock } from "bun:test";
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SESSION_QUEUE_STORAGE_KEY } from "../../shared/queue-store";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from "../../shared/storage";
import type {
  AnalysisResult,
  ExtensionSettings,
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

interface SyncMockOptions {
  initialSettings?: Partial<ExtensionSettings>;
}

const originalChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
const originalActEnvironment = Object.getOwnPropertyDescriptor(
  globalThis,
  "IS_REACT_ACT_ENVIRONMENT",
);

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let storageListeners: Set<StorageChangeListener> = new Set();
let syncStorageListeners: Set<StorageChangeListener> = new Set();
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
  syncOptions?: SyncMockOptions,
) {
  storageListeners = new Set();
  syncStorageListeners = new Set();
  zoomChangeListeners = new Set();
  tabActivatedListeners = new Set();
  tabUpdatedListeners = new Set();
  sentMessages = [];
  tabSentMessages = [];
  openOptionsPageCalls = 0;

  let currentState = initialState;
  let currentSettings: ExtensionSettings = {
    ...DEFAULT_SETTINGS,
    ...(syncOptions?.initialSettings ?? {}),
  };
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
      sync: {
        get: mock(async () => ({ [SETTINGS_STORAGE_KEY]: currentSettings })),
        onChanged: {
          addListener: mock((listener: StorageChangeListener) => {
            syncStorageListeners.add(listener);
          }),
          removeListener: mock((listener: StorageChangeListener) => {
            syncStorageListeners.delete(listener);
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
    emitSettingsChange(nextPartial: Partial<ExtensionSettings>) {
      const oldValue = currentSettings;
      currentSettings = { ...currentSettings, ...nextPartial };
      for (const listener of syncStorageListeners) {
        listener({
          [SETTINGS_STORAGE_KEY]: { oldValue, newValue: currentSettings },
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
  syncOptions?: SyncMockOptions,
) {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const controls = setupChromeMock(initialState, tabsOptions, syncOptions);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<SidePanelApp />);
  });
  return controls;
}

function getCardTrigger(jobId: string): HTMLButtonElement | null {
  return (
    container?.querySelector(
      `[data-testid='job-item-${jobId}'] button[aria-expanded]`,
    ) ?? null
  );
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
  syncStorageListeners.clear();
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

  it("orders the unified queue list FIFO by enqueuedAt ascending", async () => {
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

  it("shows live stage text for pending jobs, keeps them non-expandable, and allows deleting via monochrome trashcan SVG", async () => {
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

    // Non-expandable: no aria-expanded trigger button
    expect(queuedEl?.querySelector("button[aria-expanded]")).toBeNull();
    expect(fetchingEl?.querySelector("button[aria-expanded]")).toBeNull();
    expect(analyzingEl?.querySelector("button[aria-expanded]")).toBeNull();

    // Each pending card has a monochrome SVG trashcan delete button (no "×" text)
    for (const jobId of ["job-queued", "job-fetching", "job-analyzing"]) {
      const deleteBtn = container?.querySelector(
        `[data-testid='delete-job-${jobId}']`,
      ) as HTMLButtonElement | null;
      expect(deleteBtn).not.toBeNull();
      expect(deleteBtn?.querySelector("svg")).not.toBeNull();
      expect(deleteBtn?.textContent?.trim()).not.toBe("×");
    }

    // Clicking delete on a pending card dispatches DELETE_JOB
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='delete-job-job-fetching']",
        ) as HTMLButtonElement | null
      )?.click();
    });
    expect(sentMessages).toEqual([{ type: "DELETE_JOB", jobId: "job-fetching" }]);
  });

  it("renders collapsed ready cards with non-clickable thumbnail, onError placeholder, verdicts without bait score, fallback badge, chevron SVG, and trashcan delete without expanding", async () => {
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

    await renderSidePanel({
      activeJobId: null,
      jobs: readyJobs,
    });

    for (const verdict of verdicts) {
      expect(container?.textContent).toContain(verdict);
    }
    expect(container?.textContent).not.toContain("4.9");
    expect(container?.textContent).not.toMatch(/bait\s*score/i);

    const firstCard = container?.querySelector("[data-testid='job-item-ready-0']");
    const secondCard = container?.querySelector("[data-testid='job-item-ready-1']");
    expect(firstCard?.querySelector("[data-testid='fallback-badge']")).not.toBeNull();
    expect(secondCard?.querySelector("[data-testid='fallback-badge']")).toBeNull();

    // Collapsed card has monochrome chevron SVG and trashcan SVG (no "×")
    expect(firstCard?.querySelector(".ytai-chevron")).not.toBeNull();
    const deleteBtn = firstCard?.querySelector(
      "[data-testid='delete-job-ready-0']",
    ) as HTMLButtonElement | null;
    expect(deleteBtn?.querySelector("svg")).not.toBeNull();
    expect(deleteBtn?.textContent?.trim()).not.toBe("×");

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

    // Clicking delete button on ready card sends DELETE_JOB without expanding the card
    await act(async () => {
      deleteBtn?.click();
    });
    expect(sentMessages).toEqual([{ type: "DELETE_JOB", jobId: "ready-0" }]);
    expect(getCardTrigger("ready-0")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("handles sticky header Clear button and Settings SVG button", async () => {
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

  it("expands ready cards inline in single-open mode by default, renders expanded layout with top collapse bar and 3-column footer, and removes legacy DetailView controls", async () => {
    const v1 = makeVideo("abc123", "Deep Dive Into Local AI");
    const v2 = makeVideo("def456", "Second Summary Video");
    const job1 = makeJob({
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
    const job2 = makeJob({
      jobId: "ready-2",
      video: v2,
      stage: "ready",
      enqueuedAt: 2000,
      completedAt: 2500,
      result: makeResult(v2, {
        verdict: "CONFIRMED",
        directAnswer: "Second summary answer.",
      }),
    });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [job1, job2],
    });

    // No separate Detail view or legacy Back buttons
    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();
    expect(container?.querySelector("[data-testid='detail-back-button']")).toBeNull();
    expect(container?.querySelector("[data-testid='detail-floating-back-button']")).toBeNull();

    // Expand card 1
    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });

    const card1 = container?.querySelector("[data-testid='job-item-ready-1']");
    expect(getCardTrigger("ready-1")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("ready-2")?.getAttribute("aria-expanded")).toBe("false");
    expect(container?.querySelector("[data-testid='detail-view']")).toBeNull();

    // Slim top bar: verdict badge + bordered collapse button, NO delete button in top bar
    const topBar = card1?.querySelector("[data-testid='expanded-top-bar']");
    expect(topBar).not.toBeNull();
    expect(topBar?.querySelector("[data-testid='verdict-badge']")).not.toBeNull();
    expect(topBar?.querySelector("[data-testid='collapse-job-ready-1']")).not.toBeNull();
    expect(topBar?.querySelector("[data-testid='delete-job-ready-1']")).toBeNull();

    // Full-width 16:9 thumbnail (non-clickable)
    const thumb = card1?.querySelector("img") as HTMLImageElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute("src")).toBe("https://i.ytimg.com/vi/abc123/mqdefault.jpg");
    expect(thumb?.style.width).toBe("100%");
    expect(thumb?.style.aspectRatio).toBe("16 / 9");
    expect(thumb?.closest("a")).toBeNull();
    expect(thumb?.closest("button")).toBeNull();

    // Plain "Open on YouTube ↗" link
    const ytLink = card1?.querySelector("a") as HTMLAnchorElement | null;
    expect(ytLink?.textContent).toBe("Open on YouTube ↗");
    expect(ytLink?.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc123");
    expect(ytLink?.getAttribute("target")).toBe("_blank");
    expect(ytLink?.getAttribute("rel")).toBe("noopener noreferrer");

    // Fallback notice banner + Summary + read-only Timeline
    const banner = card1?.querySelector("[data-testid='fallback-banner']");
    expect(banner?.textContent).toMatch(/turned off in Settings/i);
    expect(banner?.textContent).toMatch(/didn't return captions/i);
    expect(banner?.querySelector("[data-testid='fallback-open-settings']")).not.toBeNull();
    expect(card1?.textContent).toContain(
      "The benchmark is real but cherry-picks one workload.",
    );
    const timeline = card1?.querySelector("[data-testid='key-moments-list']");
    expect(timeline?.textContent).toContain("0:10");
    expect(timeline?.textContent).toContain("Claims 10x speedup");
    expect(timeline?.querySelectorAll("a").length).toBe(0);
    expect(timeline?.querySelectorAll("button").length).toBe(0);

    // 3-column bottom footer: [⌃ Collapse] | [Queue] | [trash SVG icon-only]
    const footer = card1?.querySelector("[data-testid='expanded-footer']") as HTMLElement | null;
    expect(footer).not.toBeNull();
    expect(footer?.style.display).toBe("grid");
    expect(footer?.style.gridTemplateColumns).toBe("1fr 1fr auto");
    const footerCollapse = footer?.querySelector(
      "[data-testid='footer-collapse-job-ready-1']",
    ) as HTMLButtonElement | null;
    const footerQueue = footer?.querySelector(
      "[data-testid='footer-add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    const footerRemove = footer?.querySelector(
      "[data-testid='delete-job-ready-1']",
    ) as HTMLButtonElement | null;
    expect(footerCollapse?.textContent).toContain("Collapse");
    expect(footerQueue?.textContent).toBe("Queue");
    expect(footerRemove?.textContent?.trim()).toBe("");
    expect(footerRemove?.getAttribute("aria-label")).toBe("Remove Deep Dive Into Local AI");
    expect(footerRemove?.getAttribute("title")).toBe("Remove");
    expect(footerRemove?.querySelector("svg")).not.toBeNull();

    // Expanding card 2 in single-open mode collapses card 1
    await act(async () => {
      getCardTrigger("ready-2")?.click();
    });
    expect(getCardTrigger("ready-1")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("ready-2")?.getAttribute("aria-expanded")).toBe("true");

    // Bottom footer Collapse button collapses card 2
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='footer-collapse-job-ready-2']",
        ) as HTMLButtonElement | null
      )?.click();
    });
    expect(getCardTrigger("ready-2")?.getAttribute("aria-expanded")).toBe("false");

    // Clicking anywhere on the expanded top bar (e.g. the bar itself or status badge) collapses the card
    await act(async () => {
      getCardTrigger("ready-2")?.click();
    });
    expect(getCardTrigger("ready-2")?.getAttribute("aria-expanded")).toBe("true");
    const topBar2 = container?.querySelector(
      "[data-testid='job-item-ready-2'] [data-testid='expanded-top-bar']",
    ) as HTMLElement | null;
    expect(topBar2?.tagName).toBe("BUTTON");
    await act(async () => {
      topBar2?.click();
    });
    expect(getCardTrigger("ready-2")?.getAttribute("aria-expanded")).toBe("false");

    // Bottom footer Remove button sends DELETE_JOB
    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });
    await act(async () => {
      (
        container?.querySelector(
          "[data-testid='delete-job-ready-1']",
        ) as HTMLButtonElement | null
      )?.click();
    });
    expect(sentMessages).toEqual([{ type: "DELETE_JOB", jobId: "ready-1" }]);

    // Pruning stale expanded IDs when queue clears
    await act(async () => {
      emitQueueChange({ jobs: [], activeJobId: null });
    });
    expect(container?.querySelector("[data-testid='empty-state']")).not.toBeNull();
  });

  it("supports live allowMultiExpand toggle and trims open cards to most recently expanded when switched back to single-open", async () => {
    const v1 = makeVideo("m1", "Multi One");
    const v2 = makeVideo("m2", "Multi Two");
    const v3 = makeVideo("m3", "Multi Three");
    const controls = await renderSidePanel(
      {
        activeJobId: null,
        jobs: [
          makeJob({ jobId: "j1", video: v1, stage: "ready", enqueuedAt: 1000, result: makeResult(v1) }),
          makeJob({ jobId: "j2", video: v2, stage: "ready", enqueuedAt: 2000, result: makeResult(v2) }),
          makeJob({ jobId: "j3", video: v3, stage: "ready", enqueuedAt: 3000, result: makeResult(v3) }),
        ],
      },
      undefined,
      { initialSettings: { allowMultiExpand: false } },
    );

    // Enable multi-open live via chrome.storage.sync.onChanged
    await act(async () => {
      controls.emitSettingsChange({ allowMultiExpand: true });
    });

    await act(async () => {
      getCardTrigger("j1")?.click();
    });
    await act(async () => {
      getCardTrigger("j2")?.click();
    });
    await act(async () => {
      getCardTrigger("j3")?.click();
    });

    expect(getCardTrigger("j1")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("j2")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("j3")?.getAttribute("aria-expanded")).toBe("true");

    // Disable multi-open live -> keeps only the most recently expanded card (j3)
    await act(async () => {
      controls.emitSettingsChange({ allowMultiExpand: false });
    });

    expect(getCardTrigger("j1")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("j2")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("j3")?.getAttribute("aria-expanded")).toBe("true");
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

  it("renders sticky header and PendingStatusStrip inside a shared sticky wrapper and scrolls to the active pending card on click", async () => {
    const v1 = makeVideo("v1", "Ready Video");
    const readyJob = makeJob({
      jobId: "ready-1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });
    const analyzingJob = makeJob({
      jobId: "pending-1",
      video: makeVideo("v2", "Analyzing Pending Video"),
      stage: "analyzing",
      enqueuedAt: 2000,
    });
    const queuedJob = makeJob({
      jobId: "pending-2",
      video: makeVideo("v3", "Queued Pending Video"),
      stage: "queued",
      enqueuedAt: 3000,
    });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: "pending-1",
      jobs: [readyJob, analyzingJob, queuedJob],
    });

    const header = container?.querySelector("header") as HTMLElement | null;
    const strip = container?.querySelector(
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
    expect(strip?.textContent).toContain("Analyzing…");
    expect(strip?.textContent).toContain("Analyzing Pending Video");
    expect(strip?.textContent).toContain("+1 queued");
    expect(strip?.textContent).not.toContain("⏳");
    expect(strip?.querySelector("svg")).not.toBeNull();

    const pendingCard = container?.querySelector(
      "[data-testid='job-item-pending-1']",
    ) as HTMLElement | null;
    const scrollIntoViewMock = mock(() => {});
    if (pendingCard) {
      pendingCard.scrollIntoView = scrollIntoViewMock;
    }

    await act(async () => {
      strip?.click();
    });
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    // Strip disappears when no pending jobs remain
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [readyJob] });
    });
    expect(container?.querySelector("[data-testid='background-queue-strip']")).toBeNull();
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

    await act(async () => {
      controls.emitZoomChange(99, 2.0);
    });
    expect(document.documentElement.style.fontSize).toBe("150%");

    await act(async () => {
      controls.emitZoomChange(10, 1.25);
    });
    expect(document.documentElement.style.fontSize).toBe("125%");

    await act(async () => {
      controls.emitTabActivated(20);
    });
    expect(document.documentElement.style.fontSize).toBe("150%");

    await act(async () => {
      root?.unmount();
    });
    root = undefined;
    expect(zoomChangeListeners.size).toBe(0);
    expect(tabActivatedListeners.size).toBe(0);
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("uses rem units for all inline fontSize declarations in collapsed and expanded states", async () => {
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

    assertAllInlineFontSizesUseRem();

    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });
    expect(getCardTrigger("ready-1")?.getAttribute("aria-expanded")).toBe("true");
    assertAllInlineFontSizesUseRem();
  });

  it("places 'Add to queue' directly above 'Open on YouTube ↗' in a right-aligned column inside expanded cards and enables it on www.youtube.com", async () => {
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

    // Collapsed card has no "Add to queue" button
    expect(
      container?.querySelector("[data-testid='add-to-youtube-queue-button']"),
    ).toBeNull();

    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });

    const card = container?.querySelector("[data-testid='job-item-ready-1']");
    const queueBtn = card?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    const ytLink = card?.querySelector("a") as HTMLAnchorElement | null;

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

    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });

    const getQueueBtn = () =>
      container?.querySelector(
        "[data-testid='add-to-youtube-queue-button']",
      ) as HTMLButtonElement | null;

    expect(getQueueBtn()?.disabled).toBe(true);
    expect(getQueueBtn()?.getAttribute("title")).toBe(
      "Switch to a YouTube tab to add to queue",
    );

    await act(async () => {
      controls.emitTabActivated(20, 1);
    });
    expect(getQueueBtn()?.disabled).toBe(false);

    await act(async () => {
      controls.emitTabActivated(30, 999);
    });
    expect(getQueueBtn()?.disabled).toBe(false);

    await act(async () => {
      controls.emitTabUpdated(20, { status: "loading" }, undefined);
    });
    expect(getQueueBtn()?.disabled).toBe(true);

    await act(async () => {
      controls.emitTabUpdated(20, {
        status: "loading",
        url: "https://youtube.com/results?search_query=ai",
      });
    });
    expect(getQueueBtn()?.disabled).toBe(false);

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

      await act(async () => {
        getCardTrigger("ready-1")?.click();
      });

      const getQueueBtn = () =>
        container?.querySelector(
          "[data-testid='add-to-youtube-queue-button']",
        ) as HTMLButtonElement | null;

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

      await act(async () => {
        resolvers.shift()?.({ ok: true });
      });
      expect(getQueueBtn()?.textContent).toBe("Added ✓");
      expect(getQueueBtn()?.disabled).toBe(false);
      const firstTimerEntry = Array.from(pendingTimers.entries()).find(
        ([, t]) => t.delay === 2000,
      );
      expect(firstTimerEntry).toBeDefined();

      await act(async () => {
        getQueueBtn()?.click();
      });
      expect(pendingTimers.has(firstTimerEntry![0])).toBe(false);
      expect(getQueueBtn()?.textContent).toBe("Adding…");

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

    await act(async () => {
      getCardTrigger("ready-short")?.click();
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

    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });

    const getQueueBtn = () =>
      container?.querySelector(
        "[data-testid='add-to-youtube-queue-button']",
      ) as HTMLButtonElement | null;
    const getErrorEl = () =>
      container?.querySelector(
        "[data-testid='add-to-queue-error']",
      ) as HTMLElement | null;

    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getQueueBtn()?.textContent).toBe("Add to queue");
    expect(getErrorEl()?.getAttribute("role")).toBe("alert");
    expect(getErrorEl()?.textContent).toBe(
      "YouTube tab isn't ready — reload it and try again.",
    );

    behavior = "malformed";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getErrorEl()?.textContent).toBe(
      "Could not add video to YouTube queue.",
    );

    behavior = "error";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getErrorEl()?.textContent).toBe(
      "YouTube page is not ready. Try again.",
    );

    behavior = "ok";
    await act(async () => {
      getQueueBtn()?.click();
    });
    expect(getQueueBtn()?.textContent).toBe("Added ✓");
    expect(getErrorEl()).toBeNull();
  });

  it("isolates per-card 'Add to queue' async state when multiple cards are expanded concurrently", async () => {
    const resolvers = new Map<string, (res: unknown) => void>();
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
        sendMessage: (_tabId, msg) =>
          new Promise((resolve) => {
            const videoId = (msg as { videoId: string }).videoId;
            resolvers.set(videoId, resolve);
          }),
      },
      { initialSettings: { allowMultiExpand: true } },
    );

    await act(async () => {
      getCardTrigger("ready-1")?.click();
    });
    await act(async () => {
      getCardTrigger("ready-2")?.click();
    });

    const getBtn = (jobId: string) =>
      container?.querySelector(
        `[data-testid='job-item-${jobId}'] [data-testid='add-to-youtube-queue-button']`,
      ) as HTMLButtonElement | null;

    await act(async () => {
      getBtn("ready-1")?.click();
    });
    expect(getBtn("ready-1")?.textContent).toBe("Adding…");
    expect(getBtn("ready-2")?.textContent).toBe("Add to queue");

    await act(async () => {
      getBtn("ready-2")?.click();
    });
    expect(getBtn("ready-1")?.textContent).toBe("Adding…");
    expect(getBtn("ready-2")?.textContent).toBe("Adding…");

    // Card 1 fails while Card 2 succeeds independently
    await act(async () => {
      resolvers.get("vid-one")?.({ ok: false, error: "Card 1 failed" });
      resolvers.get("vid-two")?.({ ok: true });
    });

    expect(getBtn("ready-1")?.textContent).toBe("Add to queue");
    expect(
      container?.querySelector(
        "[data-testid='job-item-ready-1'] [data-testid='add-to-queue-error']",
      )?.textContent,
    ).toBe("Card 1 failed");
    expect(getBtn("ready-2")?.textContent).toBe("Added ✓");
    expect(
      container?.querySelector(
        "[data-testid='job-item-ready-2'] [data-testid='add-to-queue-error']",
      ),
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

  it("renders failed cards with a compact Failed pill tooltip when collapsed and expands to show error reason, Add to queue, Open on YouTube, and footer controls", async () => {
    const failedVideo = makeVideo("vfail1", "Failed Caption Video");
    const failedJob = makeJob({
      jobId: "failed-1",
      video: failedVideo,
      stage: "failed",
      enqueuedAt: 1000,
      completedAt: 1500,
      error: "Transcript fetch timed out",
    });

    await renderSidePanel(
      { activeJobId: null, jobs: [failedJob] },
      {
        activeTabId: 8,
        urlByTab: { 8: "https://www.youtube.com/" },
        sendMessage: async () => ({ ok: true }),
      },
    );

    const card = container?.querySelector("[data-testid='job-item-failed-1']");
    expect(card).not.toBeNull();

    // Collapsed: compact Failed pill with error tooltip, no raw error body shown, chevron present
    const failedBadge = card?.querySelector("[data-testid='failed-badge']");
    expect(failedBadge?.textContent).toBe("Failed");
    expect(failedBadge?.getAttribute("title")).toBe("Transcript fetch timed out");
    expect(card?.querySelector("[data-testid='failure-message']")).toBeNull();
    expect(card?.querySelector(".ytai-chevron")).not.toBeNull();
    expect(getCardTrigger("failed-1")?.getAttribute("aria-expanded")).toBe("false");

    // Expand failed card
    await act(async () => {
      getCardTrigger("failed-1")?.click();
    });
    expect(getCardTrigger("failed-1")?.getAttribute("aria-expanded")).toBe("true");

    // Slim top bar: Failed pill + bordered collapse button, no top delete
    const topBar = card?.querySelector("[data-testid='expanded-top-bar']");
    expect(topBar?.querySelector("[data-testid='failed-badge']")).not.toBeNull();
    expect(topBar?.querySelector("[data-testid='collapse-job-failed-1']")).not.toBeNull();
    expect(topBar?.querySelector("[data-testid='delete-job-failed-1']")).toBeNull();

    // Full-width 16:9 thumbnail
    const thumb = card?.querySelector("img") as HTMLImageElement | null;
    expect(thumb?.style.width).toBe("100%");
    expect(thumb?.style.aspectRatio).toBe("16 / 9");

    // Error callout displays job.error
    const errEl = card?.querySelector("[data-testid='failure-message']");
    expect(errEl?.textContent).toContain("Transcript fetch timed out");

    // Open on YouTube link and Add to queue action work identically to ready cards
    const ytLink = card?.querySelector("a") as HTMLAnchorElement | null;
    expect(ytLink?.textContent).toBe("Open on YouTube ↗");
    expect(ytLink?.getAttribute("href")).toBe("https://www.youtube.com/watch?v=vfail1");

    const queueBtn = card?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement | null;
    expect(queueBtn).not.toBeNull();
    expect(queueBtn?.disabled).toBe(false);

    await act(async () => {
      queueBtn?.click();
    });
    expect(tabSentMessages).toEqual([
      {
        tabId: 8,
        message: { type: "ADD_TO_YOUTUBE_QUEUE", videoId: "vfail1" },
        options: { frameId: 0 },
      },
    ]);
    expect(queueBtn?.textContent).toBe("Added ✓");

    // Footer has Collapse and Remove
    const footer = card?.querySelector("[data-testid='expanded-footer']");
    expect(footer?.querySelector("[data-testid='footer-collapse-job-failed-1']")).not.toBeNull();
    expect(footer?.querySelector("[data-testid='delete-job-failed-1']")).not.toBeNull();

    // All inline font sizes still use rem
    const elementsWithFontSize = Array.from(
      container?.querySelectorAll("*") ?? [],
    ).filter((el): el is HTMLElement => (el as HTMLElement).style.fontSize !== "");
    for (const el of elementsWithFontSize) {
      expect(el.style.fontSize.endsWith("rem")).toBe(true);
    }
  });

  it("defines accordion disclosure transitions, pulsing dot animation, and reduced-motion rules in sidepanel.css", () => {
    const css = readFileSync(new URL("../sidepanel.css", import.meta.url), "utf8");
    expect(css).toContain(".ytai-pulse-dot");
    expect(css).toContain("@keyframes");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(".ytai-accordion-body");
    expect(css).toContain("grid-template-rows: 0fr");
    expect(css).toContain("grid-template-rows: 1fr");
    expect(css).toContain(".ytai-accordion-body-inner");
    expect(css).toContain("180ms");
  });

  it("compensates scroll position in single-open mode so collapsing a tall card above does not jump the clicked card", async () => {
    const v1 = makeVideo("s1", "Tall Card Above");
    const v2 = makeVideo("s2", "Target Card Below");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({ jobId: "j1", video: v1, stage: "ready", enqueuedAt: 1000, result: makeResult(v1) }),
        makeJob({ jobId: "j2", video: v2, stage: "ready", enqueuedAt: 2000, result: makeResult(v2) }),
      ],
    });

    // Expand j1 first
    await act(async () => {
      getCardTrigger("j1")?.click();
    });

    const card2 = container?.querySelector("[data-testid='job-item-j2']") as HTMLElement | null;
    expect(card2).not.toBeNull();

    let callCount = 0;
    const rectSpy = mock(() => {
      callCount += 1;
      // Before collapse: card2 was at top=420; after j1 collapses: card2 jumped up to top=120 (delta = -300)
      const top = callCount === 1 ? 420 : 120;
      return {
        top,
        bottom: top + 80,
        left: 0,
        right: 300,
        width: 300,
        height: 80,
        x: 0,
        y: top,
        toJSON: () => ({}),
      } as DOMRect;
    });
    card2!.getBoundingClientRect = rectSpy;

    const originalScrollBy = window.scrollBy;
    const scrollByMock = mock(() => {});
    window.scrollBy = scrollByMock as unknown as typeof window.scrollBy;

    try {
      await act(async () => {
        getCardTrigger("j2")?.click();
      });

      expect(scrollByMock).toHaveBeenCalledWith({
        top: -300,
        behavior: "instant",
      });
    } finally {
      window.scrollBy = originalScrollBy;
    }
  });

  it("enforces WAI-ARIA accordion semantics, collapses on Escape with focus restoration, and restores focus after collapse and delete", async () => {
    const v1 = makeVideo("a1", "Aria Card One");
    const v2 = makeVideo("a2", "Aria Card Two");
    const job1 = makeJob({
      jobId: "j1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });
    const job2 = makeJob({
      jobId: "j2",
      video: v2,
      stage: "ready",
      enqueuedAt: 2000,
      result: makeResult(v2),
    });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [job1, job2],
    });

    // Verify ARIA linkage & inert on collapsed body
    const trigger1 = getCardTrigger("j1");
    expect(trigger1).not.toBeNull();
    const panelId1 = trigger1?.getAttribute("aria-controls");
    expect(panelId1).toBeTruthy();
    const panel1 = document.getElementById(panelId1!);
    expect(panel1?.getAttribute("role")).toBe("region");
    expect(panel1?.getAttribute("aria-labelledby")).toBe(trigger1?.id);
    expect(panel1?.getAttribute("aria-hidden")).toBe("true");
    expect(panel1?.hasAttribute("inert")).toBe(true);

    // Expand j1 -> body is no longer inert or aria-hidden
    await act(async () => {
      trigger1?.click();
    });
    expect(panel1?.getAttribute("aria-hidden")).toBe("false");
    expect(panel1?.hasAttribute("inert")).toBe(false);

    // Focus inside expanded card and press Escape -> collapses j1 and restores focus to j1's trigger
    const footerCollapse1 = container?.querySelector(
      "[data-testid='footer-collapse-job-j1']",
    ) as HTMLButtonElement | null;
    expect(footerCollapse1).not.toBeNull();
    footerCollapse1?.focus();

    await act(async () => {
      footerCollapse1?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(getCardTrigger("j1")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(getCardTrigger("j1"));

    // Expand j1 again and click bottom footer Collapse -> restores focus to j1's trigger
    await act(async () => {
      getCardTrigger("j1")?.click();
    });
    const footerCollapseAgain = container?.querySelector(
      "[data-testid='footer-collapse-job-j1']",
    ) as HTMLButtonElement | null;
    footerCollapseAgain?.focus();
    await act(async () => {
      footerCollapseAgain?.click();
    });
    expect(getCardTrigger("j1")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(getCardTrigger("j1"));

    // Focus delete on j1 and remove j1 -> when queue updates, focus moves to next card (j2) trigger
    const delete1 = container?.querySelector(
      "[data-testid='delete-job-j1']",
    ) as HTMLButtonElement | null;
    delete1?.focus();
    await act(async () => {
      delete1?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [job2] });
    });
    expect(document.activeElement).toBe(getCardTrigger("j2"));

    // Focus delete on last remaining card (j2) and remove -> focus moves to header Settings button
    const delete2 = container?.querySelector(
      "[data-testid='delete-job-j2']",
    ) as HTMLButtonElement | null;
    delete2?.focus();
    await act(async () => {
      delete2?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [] });
    });
    expect(document.activeElement).toBe(
      container?.querySelector("[data-testid='open-options-button']") ?? null,
    );
  });

  it("keeps accordion body mounted during collapse transition so CSS Grid animates smoothly, then unmounts on transitionend", async () => {
    const v1 = makeVideo("tr1", "Smooth Collapse Video");
    await renderSidePanel({
      activeJobId: null,
      jobs: [
        makeJob({
          jobId: "j1",
          video: v1,
          stage: "ready",
          enqueuedAt: 1000,
          result: makeResult(v1),
        }),
      ],
    });

    const trigger = getCardTrigger("j1");
    const panelId = trigger?.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    expect(panel).not.toBeNull();
    // Initially collapsed: body is not mounted
    expect(panel?.querySelector("[data-testid='expanded-footer']")).toBeNull();

    // Expand -> body is mounted
    await act(async () => {
      trigger?.click();
    });
    expect(panel?.getAttribute("data-expanded")).toBe("true");
    expect(panel?.querySelector("[data-testid='expanded-footer']")).not.toBeNull();

    // Collapse -> body stays mounted while data-expanded="false" and inert so grid-template-rows animates 1fr -> 0fr
    await act(async () => {
      getCardTrigger("j1")?.click();
    });
    expect(panel?.getAttribute("data-expanded")).toBe("false");
    expect(panel?.hasAttribute("inert")).toBe(true);
    expect(panel?.querySelector("[data-testid='expanded-footer']")).not.toBeNull();

    // After grid-template-rows transitionend fires -> body unmounts cleanly
    await act(async () => {
      const event = new Event("transitionend", { bubbles: true });
      Object.defineProperty(event, "propertyName", { value: "grid-template-rows" });
      panel?.dispatchEvent(event);
    });
    expect(panel?.querySelector("[data-testid='expanded-footer']")).toBeNull();
  });

  it("auto-expands the next ready card on delete in single-expand mode, scrolls below sticky header, and focuses trigger with preventScroll", async () => {
    const v1 = makeVideo("ae1", "Card A");
    const v2 = makeVideo("ae2", "Card B");
    const v3 = makeVideo("ae3", "Card C");
    const job1 = makeJob({ jobId: "j1", video: v1, stage: "ready", enqueuedAt: 1000, result: makeResult(v1) });
    const job2 = makeJob({ jobId: "j2", video: v2, stage: "ready", enqueuedAt: 2000, result: makeResult(v2) });
    const job3 = makeJob({ jobId: "j3", video: v3, stage: "ready", enqueuedAt: 3000, result: makeResult(v3) });

    const originalScrollBy = window.scrollBy;
    const originalMatchMedia = window.matchMedia;
    const scrollByMock = mock(() => {});
    window.scrollBy = scrollByMock as unknown as typeof window.scrollBy;
    window.matchMedia = mock(() => ({ matches: false }) as MediaQueryList);

    try {
      const { emitQueueChange } = await renderSidePanel({
        activeJobId: null,
        jobs: [job1, job2, job3],
      });

      // Expand Card A
      await act(async () => {
        getCardTrigger("j1")?.click();
      });
      expect(getCardTrigger("j1")?.getAttribute("aria-expanded")).toBe("true");

      // Mock sticky header height = 56 and Card B top = 216 => delta = 216 - (56 + 10) = 150
      const stickyWrapper = container?.querySelector("header")?.parentElement;
      if (stickyWrapper) {
        stickyWrapper.getBoundingClientRect = () =>
          ({ top: 0, height: 56, bottom: 56, left: 0, right: 320, width: 320, x: 0, y: 0, toJSON() {} }) as DOMRect;
      }
      const cardB = container?.querySelector("[data-testid='job-item-j2']") as HTMLElement | null;
      if (cardB) {
        cardB.getBoundingClientRect = () =>
          ({ top: 216, height: 100, bottom: 316, left: 0, right: 320, width: 320, x: 0, y: 216, toJSON() {} }) as DOMRect;
      }

      const focusCalls: Array<{ el: HTMLElement; options?: FocusOptions }> = [];
      const origProtoFocus = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function (
        this: HTMLElement,
        options?: FocusOptions,
      ) {
        focusCalls.push({ el: this, options });
        return origProtoFocus.call(this, options);
      };

      try {
        // Delete expanded Card A
        await act(async () => {
          (container?.querySelector("[data-testid='delete-job-j1']") as HTMLButtonElement | null)?.click();
        });
        await act(async () => {
          emitQueueChange({ activeJobId: null, jobs: [job2, job3] });
        });

        const expandedTriggerB = getCardTrigger("j2");
        expect(expandedTriggerB?.getAttribute("aria-expanded")).toBe("true");
        expect(getCardTrigger("j3")?.getAttribute("aria-expanded")).toBe("false");
        expect(scrollByMock).toHaveBeenCalledWith({ top: 150, behavior: "smooth" });
        expect(
          focusCalls.some(
            (call) =>
              call.el === expandedTriggerB &&
              call.options?.preventScroll === true,
          ),
        ).toBe(true);
        expect(document.activeElement).toBe(expandedTriggerB);
      } finally {
        HTMLElement.prototype.focus = origProtoFocus;
      }
    } finally {
      window.scrollBy = originalScrollBy;
      window.matchMedia = originalMatchMedia;
    }
  });

  it("falls back to nearest ready card above when deleting the bottom-most expanded card, skipping pending and failed cards", async () => {
    const vA = makeVideo("buA", "Card A");
    const vB = makeVideo("buB", "Card B");
    const vP = makeVideo("buP", "Pending P");
    const vF = makeVideo("buF", "Failed F");
    const vC = makeVideo("buC", "Card C");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });
    const jobB = makeJob({ jobId: "jB", video: vB, stage: "ready", enqueuedAt: 2000, result: makeResult(vB) });
    const jobP = makeJob({ jobId: "jP", video: vP, stage: "analyzing", enqueuedAt: 3000 });
    const jobF = makeJob({ jobId: "jF", video: vF, stage: "failed", enqueuedAt: 4000, error: "Boom" });
    const jobC = makeJob({ jobId: "jC", video: vC, stage: "ready", enqueuedAt: 5000, result: makeResult(vC) });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: "jP",
      jobs: [jobA, jobB, jobP, jobF, jobC],
    });

    // Expand bottom-most ready card C and delete it
    await act(async () => {
      getCardTrigger("jC")?.click();
    });
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jC']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: "jP", jobs: [jobA, jobB, jobP, jobF] });
    });

    // Skips failed F and pending P, expands nearest ready above (B)
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("jA")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("jF")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("auto-expands next ready card when deleting an expanded failed card, and skips failed cards as auto-expand targets", async () => {
    const vA = makeVideo("sfA", "Card A");
    const vF = makeVideo("sfF", "Failed F");
    const vB = makeVideo("sfB", "Card B");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });
    const jobF = makeJob({ jobId: "jF", video: vF, stage: "failed", enqueuedAt: 2000, error: "Err" });
    const jobB = makeJob({ jobId: "jB", video: vB, stage: "ready", enqueuedAt: 3000, result: makeResult(vB) });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [jobA, jobF, jobB],
    });

    // Case 1: Delete expanded A -> skips F, expands B
    await act(async () => {
      getCardTrigger("jA")?.click();
    });
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jA']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobF, jobB] });
    });
    expect(getCardTrigger("jF")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("true");

    // Case 2: Expand failed F and delete F -> auto-expands B
    await act(async () => {
      getCardTrigger("jF")?.click();
    });
    expect(getCardTrigger("jF")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("false");

    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jF']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobB] });
    });
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("does not auto-expand on collapsed delete, preserves expanded cards, and only restores focus when focus was inside deleted card", async () => {
    const vA = makeVideo("cdA", "Card A");
    const vB = makeVideo("cdB", "Card B");
    const vC = makeVideo("cdC", "Card C");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });
    const jobB = makeJob({ jobId: "jB", video: vB, stage: "ready", enqueuedAt: 2000, result: makeResult(vB) });
    const jobC = makeJob({ jobId: "jC", video: vC, stage: "ready", enqueuedAt: 3000, result: makeResult(vC) });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [jobA, jobB, jobC],
    });

    // Expand A; keep B and C collapsed
    await act(async () => {
      getCardTrigger("jA")?.click();
    });

    // Focus outside B (on A's trigger), then click delete on collapsed B
    getCardTrigger("jA")?.focus();
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jB']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobA, jobC] });
    });

    // A remains expanded, C stays collapsed, focus stays on A's trigger (not stolen to Settings)
    expect(getCardTrigger("jA")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("jC")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(getCardTrigger("jA"));

    // Focus inside collapsed C and delete C -> focus restores to adjacent A's trigger
    const deleteC = container?.querySelector("[data-testid='delete-job-jC']") as HTMLButtonElement | null;
    deleteC?.focus();
    await act(async () => {
      deleteC?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobA] });
    });
    expect(getCardTrigger("jA")?.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(getCardTrigger("jA"));
  });

  it("does not auto-expand when allowMultiExpand is true or autoExpandNextOnDelete is false", async () => {
    const vA = makeVideo("disA", "Card A");
    const vB = makeVideo("disB", "Card B");
    const vC = makeVideo("disC", "Card C");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });
    const jobB = makeJob({ jobId: "jB", video: vB, stage: "ready", enqueuedAt: 2000, result: makeResult(vB) });
    const jobC = makeJob({ jobId: "jC", video: vC, stage: "ready", enqueuedAt: 3000, result: makeResult(vC) });

    const { emitQueueChange, emitSettingsChange } = await renderSidePanel(
      { activeJobId: null, jobs: [jobA, jobB, jobC] },
      undefined,
      { initialSettings: { allowMultiExpand: true, autoExpandNextOnDelete: true } },
    );

    // Expand A and B in multi-expand mode, delete A -> B stays expanded, C stays collapsed
    await act(async () => {
      getCardTrigger("jA")?.click();
    });
    await act(async () => {
      getCardTrigger("jB")?.click();
    });
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jA']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobB, jobC] });
    });
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("true");
    expect(getCardTrigger("jC")?.getAttribute("aria-expanded")).toBe("false");

    // Switch to single-expand with autoExpandNextOnDelete: false, delete expanded B -> C stays collapsed
    await act(async () => {
      emitSettingsChange({ allowMultiExpand: false, autoExpandNextOnDelete: false });
    });
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jB']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobC] });
    });
    expect(getCardTrigger("jC")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("restores fallback focus when deleting the only ready card", async () => {
    const vA = makeVideo("onlyA", "Only Ready");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [jobA],
    });

    await act(async () => {
      getCardTrigger("jA")?.click();
    });
    const deleteA = container?.querySelector("[data-testid='delete-job-jA']") as HTMLButtonElement | null;
    deleteA?.focus();
    await act(async () => {
      deleteA?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [] });
    });

    expect(container?.querySelector("[data-testid='empty-state']")).not.toBeNull();
    expect(document.activeElement).toBe(
      container?.querySelector("[data-testid='open-options-button']") ?? null,
    );
  });

  it("cancels pending auto-expand when Clear or manual expand/collapse occurs before DELETE_JOB settles", async () => {
    const vA = makeVideo("ccA", "Card A");
    const vB = makeVideo("ccB", "Card B");
    const vC = makeVideo("ccC", "Card C");
    const jobA = makeJob({ jobId: "jA", video: vA, stage: "ready", enqueuedAt: 1000, result: makeResult(vA) });
    const jobB = makeJob({ jobId: "jB", video: vB, stage: "ready", enqueuedAt: 2000, result: makeResult(vB) });
    const jobC = makeJob({ jobId: "jC", video: vC, stage: "ready", enqueuedAt: 3000, result: makeResult(vC) });

    const { emitQueueChange } = await renderSidePanel({
      activeJobId: null,
      jobs: [jobA, jobB, jobC],
    });

    // Case 1: Delete expanded A, then manually expand C before A leaves queue -> C stays expanded (B does NOT auto-expand)
    await act(async () => {
      getCardTrigger("jA")?.click();
    });
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jA']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      getCardTrigger("jC")?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobB, jobC] });
    });
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("false");
    expect(getCardTrigger("jC")?.getAttribute("aria-expanded")).toBe("true");

    // Case 2: Delete expanded C, then click Clear before C leaves queue -> B does NOT auto-expand
    await act(async () => {
      (container?.querySelector("[data-testid='delete-job-jC']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      (container?.querySelector("[data-testid='clear-queue-button']") as HTMLButtonElement | null)?.click();
    });
    await act(async () => {
      emitQueueChange({ activeJobId: null, jobs: [jobB] });
    });
    expect(getCardTrigger("jB")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("renders 3-button footer in order, syncs Queue with top Add to queue, disables delete while adding, and routes queue errors inline by trigger source", async () => {
    const v1 = makeVideo("fq1", "Footer Queue Video");
    const job1 = makeJob({
      jobId: "j1",
      video: v1,
      stage: "ready",
      enqueuedAt: 1000,
      result: makeResult(v1),
    });

    let resolveQueue: ((value: unknown) => void) | undefined;
    let nextResponse: unknown = { ok: true };

    await renderSidePanel(
      { activeJobId: null, jobs: [job1] },
      {
        activeTabId: 7,
        urlByTab: { 7: "https://www.youtube.com/watch?v=other" },
        sendMessage: () =>
          new Promise((resolve) => {
            resolveQueue = resolve;
          }),
      },
    );

    await act(async () => {
      getCardTrigger("j1")?.click();
    });

    const card = container?.querySelector("[data-testid='job-item-j1']") as HTMLElement | null;
    const footer = card?.querySelector("[data-testid='expanded-footer']") as HTMLElement | null;
    expect(footer).not.toBeNull();

    // Order: Collapse, Queue, icon-only delete
    const footerButtons = Array.from(footer?.querySelectorAll("button") ?? []);
    expect(footerButtons.map((b) => b.getAttribute("data-testid"))).toEqual([
      "footer-collapse-job-j1",
      "footer-add-to-youtube-queue-button",
      "delete-job-j1",
    ]);

    const topQueueBtn = card?.querySelector(
      "[data-testid='add-to-youtube-queue-button']",
    ) as HTMLButtonElement;
    const footerQueueBtn = card?.querySelector(
      "[data-testid='footer-add-to-youtube-queue-button']",
    ) as HTMLButtonElement;
    const footerDeleteBtn = footer?.querySelector(
      "[data-testid='delete-job-j1']",
    ) as HTMLButtonElement;

    // Click footer Queue -> both buttons enter Adding… and footer delete is disabled
    await act(async () => {
      footerQueueBtn.click();
    });
    expect(footerQueueBtn.textContent).toBe("Adding…");
    expect(topQueueBtn.textContent).toBe("Adding…");
    expect(footerQueueBtn.disabled).toBe(true);
    expect(topQueueBtn.disabled).toBe(true);
    expect(footerDeleteBtn.disabled).toBe(true);

    // Resolve success -> both buttons show Added ✓ and delete re-enables
    await act(async () => {
      resolveQueue?.(nextResponse);
    });
    expect(footerQueueBtn.textContent).toBe("Added ✓");
    expect(topQueueBtn.textContent).toBe("Added ✓");
    expect(footerDeleteBtn.disabled).toBe(false);

    // Trigger failure from footer Queue -> single role="alert" directly below expanded-footer
    nextResponse = { ok: false, error: "Footer queue failed" };
    await act(async () => {
      footerQueueBtn.click();
    });
    await act(async () => {
      resolveQueue?.(nextResponse);
    });
    const alertsAfterFooterFail = Array.from(
      card?.querySelectorAll("[role='alert'][data-testid='add-to-queue-error']") ?? [],
    );
    expect(alertsAfterFooterFail.length).toBe(1);
    expect(alertsAfterFooterFail[0]?.textContent).toBe("Footer queue failed");
    expect(footer?.nextElementSibling).toBe(alertsAfterFooterFail[0]);

    // Trigger failure from top Add to queue -> single role="alert" at top, not below footer
    nextResponse = { ok: false, error: "Top queue failed" };
    await act(async () => {
      topQueueBtn.click();
    });
    await act(async () => {
      resolveQueue?.(nextResponse);
    });
    const alertsAfterTopFail = Array.from(
      card?.querySelectorAll("[role='alert'][data-testid='add-to-queue-error']") ?? [],
    );
    expect(alertsAfterTopFail.length).toBe(1);
    expect(alertsAfterTopFail[0]?.textContent).toBe("Top queue failed");
    expect(footer?.nextElementSibling).toBeNull();
  });
});
