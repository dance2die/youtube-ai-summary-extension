import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { SESSION_QUEUE_STORAGE_KEY } from "../../src/shared/queue-store";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from "../../src/shared/storage";
import type {
  AnalysisResult,
  ExtensionMessage,
  ExtensionSettings,
  SessionQueueState,
  VideoMetadata,
} from "../../src/shared/types";

type RuntimeMessageListener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | void;

type ContextMenuClickListener = (
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
) => void;

type SyncChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
) => void;

const g = globalThis as Record<string, unknown>;
const originalChrome = g.chrome;
const originalDefineBackground = g.defineBackground;

function makeVideo(id: string, title = `Video ${id}`): VideoMetadata {
  return {
    videoId: id,
    title,
    channelName: "Test Channel",
    durationText: "6:12",
    viewCountText: "42K views",
    videoUrl: `https://www.youtube.com/watch?v=${id}`,
    isShorts: false,
  };
}

function makeResult(video: VideoMetadata): AnalysisResult {
  return {
    video,
    intent: "summary",
    outputLang: "en",
    topicTag: "Tech",
    verdict: "CONFIRMED",
    directAnswer: "Summary answer.",
    keyMoments: [{ seconds: 10, timeLabel: "0:10", text: "Key moment" }],
    fallback: {
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: ["Built-in AI disabled in settings"],
    },
    transcriptSource: "youtube-captions",
  };
}

interface MockChromeEnv {
  sessionStore: Record<string, unknown>;
  syncStore: Record<string, unknown>;
  badgeTexts: string[];
  badgeBgColors: string[];
  badgeTextColors: string[];
  panelBehaviorCalls: Array<{ openPanelOnActionClick: boolean }>;
  contextMenuCreateCalls: Array<Record<string, unknown>>;
  contextMenuUpdateCalls: Array<{ id: string; props: Record<string, unknown> }>;
  tabMessages: Array<{ tabId: number; message: ExtensionMessage; options?: { frameId?: number } }>;
  queriedTabs: Array<{ id?: number; active?: boolean; url?: string }>;
  tabMessageResponder: (message: ExtensionMessage) => Promise<unknown>;
  offscreenCreateCalls: number;
  offscreenCloseCalls: number;
  runOffscreenHandler: (msg: Extract<ExtensionMessage, { type: "RUN_OFFSCREEN_ANALYSIS" }>) => Promise<ExtensionMessage>;
  fireInstalled: () => void;
  fireStartup: () => void;
  sendRuntimeMessage: (msg: ExtensionMessage, sender?: chrome.runtime.MessageSender) => Promise<unknown>;
  clickContextMenu: (info: Partial<chrome.contextMenus.OnClickData>, tab?: Partial<chrome.tabs.Tab>) => void;
  emitSyncChange: (nextSettings: ExtensionSettings) => void;
}

function createMockChrome(initialSession?: SessionQueueState, initialSettings?: Partial<ExtensionSettings>): MockChromeEnv {
  const sessionStore: Record<string, unknown> = {};
  if (initialSession) {
    sessionStore[SESSION_QUEUE_STORAGE_KEY] = initialSession;
  }
  const syncStore: Record<string, unknown> = {
    [SETTINGS_STORAGE_KEY]: { ...DEFAULT_SETTINGS, ...initialSettings },
  };

  const onInstalledListeners: Array<() => void> = [];
  const onStartupListeners: Array<() => void> = [];
  const onMessageListeners: RuntimeMessageListener[] = [];
  const onContextClickListeners: ContextMenuClickListener[] = [];
  const onSyncChangedListeners: SyncChangeListener[] = [];

  const badgeTexts: string[] = [];
  const badgeBgColors: string[] = [];
  const badgeTextColors: string[] = [];
  const panelBehaviorCalls: Array<{ openPanelOnActionClick: boolean }> = [];
  const contextMenuCreateCalls: Array<Record<string, unknown>> = [];
  const contextMenuUpdateCalls: Array<{ id: string; props: Record<string, unknown> }> = [];
  const tabMessages: Array<{ tabId: number; message: ExtensionMessage; options?: { frameId?: number } }> = [];

  const env: MockChromeEnv = {
    sessionStore,
    syncStore,
    badgeTexts,
    badgeBgColors,
    badgeTextColors,
    panelBehaviorCalls,
    contextMenuCreateCalls,
    contextMenuUpdateCalls,
    tabMessages,
    queriedTabs: [],
    tabMessageResponder: async () => undefined,
    offscreenCreateCalls: 0,
    offscreenCloseCalls: 0,
    runOffscreenHandler: async (msg) => ({
      type: "ANALYSIS_RESULT",
      jobId: msg.jobId,
      result: makeResult(msg.video),
    }),
    fireInstalled: () => {
      for (const fn of onInstalledListeners) fn();
    },
    fireStartup: () => {
      for (const fn of onStartupListeners) fn();
    },
    sendRuntimeMessage: (msg, sender = {}) =>
      new Promise((resolve) => {
        let handledAsync = false;
        for (const listener of onMessageListeners) {
          const ret = listener(msg, sender, (resp) => {
            handledAsync = true;
            resolve(resp);
          });
          if (ret === true) {
            handledAsync = true;
          }
        }
        if (!handledAsync) resolve(undefined);
      }),
    clickContextMenu: (info, tab) => {
      for (const fn of onContextClickListeners) {
        fn(info as chrome.contextMenus.OnClickData, tab as chrome.tabs.Tab);
      }
    },
    emitSyncChange: (nextSettings) => {
      const oldValue = syncStore[SETTINGS_STORAGE_KEY];
      syncStore[SETTINGS_STORAGE_KEY] = nextSettings;
      for (const fn of onSyncChangedListeners) {
        fn({ [SETTINGS_STORAGE_KEY]: { oldValue, newValue: nextSettings } });
      }
    },
  };

  let offscreenOpen = false;

  g.chrome = {
    sidePanel: {
      setPanelBehavior: mock(async (behavior: { openPanelOnActionClick: boolean }) => {
        panelBehaviorCalls.push(behavior);
      }),
    },
    action: {
      setBadgeText: mock(async ({ text }: { text: string }) => {
        badgeTexts.push(text);
      }),
      setBadgeBackgroundColor: mock(async ({ color }: { color: string }) => {
        badgeBgColors.push(color);
      }),
      setBadgeTextColor: mock(async ({ color }: { color: string }) => {
        badgeTextColors.push(color);
      }),
    },
    contextMenus: {
      removeAll: mock((cb?: () => void) => {
        cb?.();
        return Promise.resolve();
      }),
      create: mock((props: Record<string, unknown>, cb?: () => void) => {
        contextMenuCreateCalls.push(props);
        cb?.();
      }),
      update: mock(async (id: string, props: Record<string, unknown>) => {
        contextMenuUpdateCalls.push({ id, props });
      }),
      onClicked: {
        addListener: (fn: ContextMenuClickListener) => onContextClickListeners.push(fn),
      },
    },
    offscreen: {
      Reason: { WORKERS: "WORKERS" },
      createDocument: mock(async () => {
        env.offscreenCreateCalls += 1;
        offscreenOpen = true;
      }),
      closeDocument: mock(async () => {
        env.offscreenCloseCalls += 1;
        offscreenOpen = false;
      }),
    },
    tabs: {
      query: mock(async () => env.queriedTabs),
      sendMessage: mock(async (tabId: number, message: ExtensionMessage, options?: { frameId?: number }) =>
        {
          tabMessages.push({ tabId, message, options });
          return env.tabMessageResponder(message);
        }),
    },
    storage: {
      session: {
        get: mock(async (key: string) => ({ [key]: sessionStore[key] })),
        set: mock(async (items: Record<string, unknown>) => {
          Object.assign(sessionStore, items);
        }),
      },
      sync: {
        get: mock(async (key: string) => ({ [key]: syncStore[key] })),
        set: mock(async (items: Record<string, unknown>) => {
          Object.assign(syncStore, items);
        }),
        onChanged: {
          addListener: (fn: SyncChangeListener) => onSyncChangedListeners.push(fn),
        },
      },
    },
    runtime: {
      lastError: undefined,
      getURL: (path: string) => `chrome-extension://test-id/${path}`,
      getContexts: mock(async () => (offscreenOpen ? [{ contextType: "OFFSCREEN_DOCUMENT" }] : [])),
      onInstalled: {
        addListener: (fn: () => void) => onInstalledListeners.push(fn),
      },
      onStartup: {
        addListener: (fn: () => void) => onStartupListeners.push(fn),
      },
      onMessage: {
        addListener: (fn: RuntimeMessageListener) => onMessageListeners.push(fn),
      },
      sendMessage: mock(async (msg: ExtensionMessage) => {
        if (msg.type === "RUN_OFFSCREEN_ANALYSIS") {
          return env.runOffscreenHandler(msg);
        }
        return undefined;
      }),
    },
  };

  return env;
}

async function flushMicrotasks(ticks = 10): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  g.defineBackground = (fn: () => void) => fn;
});

afterEach(() => {
  if (originalChrome === undefined) delete g.chrome;
  else g.chrome = originalChrome;

  if (originalDefineBackground === undefined) delete g.defineBackground;
  else g.defineBackground = originalDefineBackground;
});

describe("entrypoints/background.ts orchestration", () => {
  it("formats context menu titles with the (&X) keyboard mnemonic", async () => {
    const { formatContextMenuTitle } = await import("../background");
    expect(formatContextMenuTitle("AI: Summary")).toBe("🤖 AI: Summary (&X)");
    expect(formatContextMenuTitle("AI: Answer this")).toBe("🤖 AI: Answer this (&X)");
    expect(formatContextMenuTitle("AI: Why watch?")).toBe("🤖 AI: Why watch? (&X)");
  });

  it("responds to ENQUEUE_VIDEO with an error (no success status) when persisting fails", async () => {
    const env = createMockChrome();
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    await flushMicrotasks();

    const chromeMock = g.chrome as { storage: { session: { set: unknown } } };
    chromeMock.storage.session.set = mock(async () => {
      throw new Error("quota exceeded");
    });

    const resp = (await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("failwrite"),
    })) as { status?: string; error?: string };

    expect(resp.status).toBeUndefined();
    expect(typeof resp.error).toBe("string");
    expect(resp.error?.length).toBeGreaterThan(0);
  });

  it("configures openPanelOnActionClick on install & startup and creates 🤖 context menu idempotently", async () => {
    const env = createMockChrome();
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    env.fireInstalled();
    env.fireStartup();
    await flushMicrotasks();

    expect(env.panelBehaviorCalls.length).toBeGreaterThanOrEqual(2);
    expect(env.panelBehaviorCalls.every((c) => c.openPanelOnActionClick === true)).toBe(true);
    expect(env.contextMenuCreateCalls).toHaveLength(1);
    expect(env.contextMenuCreateCalls[0]?.id).toBe("yt-ai-insight-context-item");
    expect(env.contextMenuCreateCalls[0]?.title).toBe("🤖 AI: Summary (&X)");

    // UPDATE_CONTEXT_MENU formats menuLabel with 🤖 prefix and (&X) mnemonic
    await env.sendRuntimeMessage({
      type: "UPDATE_CONTEXT_MENU",
      video: makeVideo("v1", "Did it actually work?"),
    });
    expect(env.contextMenuUpdateCalls[0]?.id).toBe("yt-ai-insight-context-item");
    expect(env.contextMenuUpdateCalls[0]?.props.title).toBe("🤖 AI: Answer this (&X)");

    await env.sendRuntimeMessage({
      type: "UPDATE_CONTEXT_MENU",
      video: makeVideo("v2", "You need to see this before you buy"),
    });
    expect(env.contextMenuUpdateCalls[1]?.props.title).toBe("🤖 AI: Why watch? (&X)");

    await env.sendRuntimeMessage({
      type: "UPDATE_CONTEXT_MENU",
      video: makeVideo("v3", "Regular TypeScript tutorial"),
    });
    expect(env.contextMenuUpdateCalls[2]?.props.title).toBe("🤖 AI: Summary (&X)");
  });

  it("enqueues videos sequentially (1-at-a-time), blocks duplicates, updates badge, and handles progress", async () => {
    const env = createMockChrome();
    let resolveFirst!: (msg: ExtensionMessage) => void;
    let runCount = 0;

    env.runOffscreenHandler = (msg) => {
      runCount += 1;
      if (runCount === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({
        type: "ANALYSIS_RESULT",
        jobId: msg.jobId,
        result: makeResult(msg.video),
      });
    };

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    const resp1 = (await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("vid1"),
    })) as { status: string };
    expect(resp1.status).toBe("queued");

    const resp2 = (await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("vid2"),
    })) as { status: string };
    expect(resp2.status).toBe("queued");

    // Duplicate while active/queued
    const dupResp = (await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("vid1"),
    })) as { status: string };
    expect(dupResp.status).toBe("duplicate-queued");

    await flushMicrotasks();
    // Strictly 1-at-a-time: only vid1 should have been dispatched to offscreen
    expect(runCount).toBe(1);
    expect(env.badgeTexts).toContain("2");

    const stateMid = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    const activeJobId = stateMid.activeJobId!;
    expect(activeJobId).toBeTruthy();

    // Progress tick updates active job to analyzing
    await env.sendRuntimeMessage({
      type: "ANALYSIS_PROGRESS",
      jobId: activeJobId,
      stage: "analyzing",
    });
    await flushMicrotasks();
    const stateAnalyzing = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(stateAnalyzing.jobs.find((j) => j.jobId === activeJobId)?.stage).toBe("analyzing");

    // Complete first job -> second job runs automatically -> badge clears to ""
    resolveFirst({
      type: "ANALYSIS_RESULT",
      jobId: activeJobId,
      result: makeResult(makeVideo("vid1")),
    });
    await flushMicrotasks(20);

    expect(runCount).toBe(2);
    const finalState = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(finalState.activeJobId).toBeNull();
    expect(finalState.jobs.every((j) => j.stage === "ready")).toBe(true);
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("");

    // Duplicate while ready
    const dupReady = (await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("vid1"),
    })) as { status: string };
    expect(dupReady.status).toBe("duplicate-ready");
  });

  it("handles context menu click with info.linkUrl fallback and sends QUEUE_TOAST to tab, silent no-op on non-video", async () => {
    const env = createMockChrome();
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    const toasts = () => env.tabMessages.filter((m) => m.message.type === "QUEUE_TOAST");

    // Non-video right-click with no lastContextVideo -> silent no-op
    env.clickContextMenu(
      { menuItemId: "yt-ai-insight-context-item", linkUrl: "https://www.youtube.com/feed/subscriptions" },
      { id: 7 },
    );
    await flushMicrotasks();
    expect(env.tabMessages).toHaveLength(0);

    // Valid video linkUrl fallback without prior UPDATE_CONTEXT_MENU and no page answer
    env.clickContextMenu(
      { menuItemId: "yt-ai-insight-context-item", linkUrl: "https://www.youtube.com/shorts/short42" },
      { id: 7 },
    );
    await flushMicrotasks(15);

    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]?.tabId).toBe(7);
    // The URL must never be used as a title; unknown title stays empty
    expect(toasts()[0]?.message).toEqual({
      type: "QUEUE_TOAST",
      status: "queued",
      title: "",
    });
    const state = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(state.jobs[0]?.video.videoId).toBe("short42");
    expect(state.jobs[0]?.video.isShorts).toBe(true);
    expect(state.jobs[0]?.video.title).toBe("");
  });

  it("asks the clicked tab/frame for the real video metadata when lastContextVideo is missing", async () => {
    const env = createMockChrome();
    const pageVideo = makeVideo("abc123", "Real Page Title");
    env.tabMessageResponder = async (message) =>
      message.type === "GET_VIDEO_METADATA" && message.videoId === "abc123"
        ? { video: pageVideo }
        : undefined;

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    env.clickContextMenu(
      {
        menuItemId: "yt-ai-insight-context-item",
        linkUrl: "https://www.youtube.com/watch?v=abc123&pp=ugUEEgJlbg%3D%3D",
        frameId: 0,
      },
      { id: 9 },
    );
    await flushMicrotasks(15);

    const request = env.tabMessages.find((m) => m.message.type === "GET_VIDEO_METADATA");
    expect(request?.tabId).toBe(9);
    expect(request?.message).toEqual({ type: "GET_VIDEO_METADATA", videoId: "abc123" });
    expect(request?.options).toEqual({ frameId: 0 });

    const state = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(state.jobs[0]?.video.title).toBe("Real Page Title");
    expect(
      env.tabMessages.find((m) => m.message.type === "QUEUE_TOAST")?.message,
    ).toEqual({ type: "QUEUE_TOAST", status: "queued", title: "Real Page Title" });
  });

  it("ignores page metadata for a different video and falls back to an empty title", async () => {
    const env = createMockChrome();
    env.tabMessageResponder = async () => ({ video: makeVideo("someOtherId", "Wrong Title") });

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    env.clickContextMenu(
      { menuItemId: "yt-ai-insight-context-item", linkUrl: "https://www.youtube.com/watch?v=abc123" },
      { id: 9 },
    );
    await flushMicrotasks(15);

    const state = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(state.jobs[0]?.video.videoId).toBe("abc123");
    expect(state.jobs[0]?.video.title).toBe("");
  });

  it("reconciles orphaned activeJobId on startup and resumes remaining queued jobs", async () => {
    const initial: SessionQueueState = {
      activeJobId: "orphan-1",
      jobs: [
        {
          jobId: "orphan-1",
          video: makeVideo("v1"),
          stage: "analyzing",
          enqueuedAt: 1000,
        },
        {
          jobId: "queued-2",
          video: makeVideo("v2"),
          stage: "queued",
          enqueuedAt: 2000,
        },
      ],
    };
    const env = createMockChrome(initial);
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    await flushMicrotasks(20);

    const finalState = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    const orphan = finalState.jobs.find((j) => j.jobId === "orphan-1");
    const second = finalState.jobs.find((j) => j.jobId === "queued-2");
    expect(orphan?.stage).toBe("failed");
    expect(orphan?.error).toContain("Interrupted");
    expect(second?.stage).toBe("ready");
    expect(finalState.activeJobId).toBeNull();
  });

  it("handles offscreen watchdog timeout by closing offscreen document, failing job, and advancing", async () => {
    const env = createMockChrome();
    let call = 0;
    env.runOffscreenHandler = (msg) => {
      call += 1;
      if (call === 1) {
        return new Promise(() => {}); // Hang forever
      }
      return Promise.resolve({
        type: "ANALYSIS_RESULT",
        jobId: msg.jobId,
        result: makeResult(msg.video),
      });
    };

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners({ jobTimeoutMs: 25 });

    await env.sendRuntimeMessage({ type: "ENQUEUE_VIDEO", video: makeVideo("hang1") });
    await env.sendRuntimeMessage({ type: "ENQUEUE_VIDEO", video: makeVideo("ok2") });

    await new Promise((resolve) => setTimeout(resolve, 80));
    await flushMicrotasks(15);

    expect(env.offscreenCloseCalls).toBeGreaterThanOrEqual(1);
    const state = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(state.jobs.find((j) => j.video.videoId === "hang1")?.stage).toBe("failed");
    expect(state.jobs.find((j) => j.video.videoId === "ok2")?.stage).toBe("ready");
  });

  it("trims terminal jobs immediately when maxSavedSummaries is lowered in chrome.storage.sync", async () => {
    const initial: SessionQueueState = {
      activeJobId: null,
      jobs: [
        { jobId: "j1", video: makeVideo("1"), stage: "ready", enqueuedAt: 1, completedAt: 10 },
        { jobId: "j2", video: makeVideo("2"), stage: "ready", enqueuedAt: 2, completedAt: 20 },
        { jobId: "j3", video: makeVideo("3"), stage: "failed", enqueuedAt: 3, completedAt: 30, error: "err" },
      ],
    };
    const env = createMockChrome(initial, { maxSavedSummaries: 100 });
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    await flushMicrotasks();

    env.emitSyncChange({ useBuiltInAI: false, maxSavedSummaries: 1, allowMultiExpand: false, autoExpandNextOnDelete: true });
    await flushMicrotasks();

    const state = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(state.jobs.map((j) => j.jobId)).toEqual(["j3"]);
  });

  it("handles DELETE_JOB, CLEAR_SESSION_QUEUE, and RESET_SESSION_QUEUE", async () => {
    const initial: SessionQueueState = {
      activeJobId: null,
      jobs: [
        { jobId: "j1", video: makeVideo("1"), stage: "ready", enqueuedAt: 1, completedAt: 10 },
        { jobId: "j2", video: makeVideo("2"), stage: "ready", enqueuedAt: 2, completedAt: 20 },
      ],
    };
    const env = createMockChrome(initial);
    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    await flushMicrotasks();

    await env.sendRuntimeMessage({ type: "DELETE_JOB", jobId: "j1" });
    await flushMicrotasks();
    expect((env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState).jobs.map((j) => j.jobId)).toEqual(["j2"]);

    await env.sendRuntimeMessage({ type: "RESET_SESSION_QUEUE" });
    await flushMicrotasks();
    expect((env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState).jobs).toEqual([]);
  });

  it("handles DELETE_JOB for queued and active fetching/analyzing jobs, updates badge immediately, and ignores stale offscreen completions", async () => {
    const env = createMockChrome();
    const pendingResolvers = new Map<string, (msg: ExtensionMessage) => void>();

    env.runOffscreenHandler = (msg) =>
      new Promise((resolve) => {
        pendingResolvers.set(msg.jobId, resolve);
      });

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    await flushMicrotasks();

    await env.sendRuntimeMessage({ type: "ENQUEUE_VIDEO", video: makeVideo("v1") });
    await env.sendRuntimeMessage({ type: "ENQUEUE_VIDEO", video: makeVideo("v2") });
    await env.sendRuntimeMessage({ type: "ENQUEUE_VIDEO", video: makeVideo("v3") });
    await flushMicrotasks();

    const initialState = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    const job1 = initialState.jobs.find((j) => j.video.videoId === "v1")!;
    const job2 = initialState.jobs.find((j) => j.video.videoId === "v2")!;
    const job3 = initialState.jobs.find((j) => j.video.videoId === "v3")!;
    expect(initialState.activeJobId).toBe(job1.jobId);
    expect(job1.stage).toBe("fetching");
    expect(job2.stage).toBe("queued");
    expect(job3.stage).toBe("queued");
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("3");

    // 1. Delete a queued job (v2) -> removed immediately, activeJobId preserved, badge decrements to "2"
    await env.sendRuntimeMessage({ type: "DELETE_JOB", jobId: job2.jobId });
    await flushMicrotasks();

    const afterDeleteQueued = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(afterDeleteQueued.jobs.map((j) => j.jobId)).toEqual([job1.jobId, job3.jobId]);
    expect(afterDeleteQueued.activeJobId).toBe(job1.jobId);
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("2");

    // 2. Move v1 to analyzing, then delete active analyzing job -> removed, activeJobId cleared, badge decrements to "1"
    await env.sendRuntimeMessage({
      type: "ANALYSIS_PROGRESS",
      jobId: job1.jobId,
      stage: "analyzing",
    });
    await flushMicrotasks();
    expect(
      (env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState).jobs.find(
        (j) => j.jobId === job1.jobId,
      )?.stage,
    ).toBe("analyzing");

    await env.sendRuntimeMessage({ type: "DELETE_JOB", jobId: job1.jobId });
    await flushMicrotasks();

    const afterDeleteAnalyzing = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(afterDeleteAnalyzing.jobs.map((j) => j.jobId)).toEqual([job3.jobId]);
    expect(afterDeleteAnalyzing.activeJobId).toBeNull();
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("1");

    // Stale offscreen completion for deleted job1 must be ignored, and job3 should start running
    pendingResolvers.get(job1.jobId)!({
      type: "ANALYSIS_RESULT",
      jobId: job1.jobId,
      result: makeResult(makeVideo("v1")),
    });
    await flushMicrotasks(15);

    const afterStaleJob1 = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(afterStaleJob1.jobs.map((j) => j.jobId)).toEqual([job3.jobId]);
    expect(afterStaleJob1.activeJobId).toBe(job3.jobId);
    expect(afterStaleJob1.jobs[0]?.stage).toBe("fetching");
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("1");

    // 3. Delete active fetching job (v3) -> removed, activeJobId cleared, badge clears to ""
    await env.sendRuntimeMessage({ type: "DELETE_JOB", jobId: job3.jobId });
    await flushMicrotasks();

    const afterDeleteFetching = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(afterDeleteFetching).toEqual({ jobs: [], activeJobId: null });
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("");

    // Stale offscreen completion for deleted job3 must also be ignored
    pendingResolvers.get(job3.jobId)!({
      type: "ANALYSIS_RESULT",
      jobId: job3.jobId,
      result: makeResult(makeVideo("v3")),
    });
    await flushMicrotasks(15);

    const finalState = env.sessionStore[SESSION_QUEUE_STORAGE_KEY] as SessionQueueState;
    expect(finalState).toEqual({ jobs: [], activeJobId: null });
    expect(env.badgeTexts[env.badgeTexts.length - 1]).toBe("");
  });

  it("prefetches transcript from an active YouTube tab and forwards prefetchedVideoData to offscreen analysis", async () => {
    const env = createMockChrome();
    env.queriedTabs = [
      { id: 10, active: false, url: "https://www.youtube.com/" },
      { id: 42, active: true, url: "https://www.youtube.com/watch?v=dYhU4xr1ZP0" },
    ];
    const prefetched = {
      segments: [{ startSeconds: 1, endSeconds: 5, text: "Same-origin transcript line." }],
      chapters: [{ seconds: 0, timeLabel: "00:00", text: "Intro" }],
      title: "Real Tab Title",
    };
    env.tabMessageResponder = async (message) =>
      message.type === "FETCH_YOUTUBE_TRANSCRIPT" ? prefetched : undefined;

    const receivedOffscreenMsgs: Array<Extract<ExtensionMessage, { type: "RUN_OFFSCREEN_ANALYSIS" }>> = [];
    env.runOffscreenHandler = async (msg) => {
      receivedOffscreenMsgs.push(msg);
      return {
        type: "ANALYSIS_RESULT",
        jobId: msg.jobId,
        result: makeResult(msg.video),
      };
    };

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();

    await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("dYhU4xr1ZP0", "Test Video"),
    });
    await flushMicrotasks(20);

    const fetchCall = env.tabMessages.find((m) => m.message.type === "FETCH_YOUTUBE_TRANSCRIPT");
    expect(fetchCall?.tabId).toBe(42);
    expect(fetchCall?.message).toEqual({
      type: "FETCH_YOUTUBE_TRANSCRIPT",
      videoId: "dYhU4xr1ZP0",
      preferredLang: "en",
    });

    expect(receivedOffscreenMsgs).toHaveLength(1);
    expect(receivedOffscreenMsgs[0]?.prefetchedVideoData).toEqual(prefetched);
  });

  it("sets high-contrast badge background (#1E1F22) and text color (#FFFFFF) when syncing badge", async () => {
    const env = createMockChrome();
    env.runOffscreenHandler = () => new Promise(() => {});

    const { registerBackgroundListeners } = await import("../background");
    registerBackgroundListeners();
    await flushMicrotasks();

    await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("badge1"),
    });
    await flushMicrotasks();

    expect(env.badgeTexts).toContain("1");
    expect(env.badgeBgColors).toContain("#1E1F22");
    expect(env.badgeTextColors).toContain("#FFFFFF");

    // Also gracefully handles browsers without chrome.action.setBadgeTextColor
    const chromeMock = g.chrome as { action: { setBadgeTextColor?: unknown } };
    delete chromeMock.action.setBadgeTextColor;

    await env.sendRuntimeMessage({
      type: "ENQUEUE_VIDEO",
      video: makeVideo("badge2"),
    });
    await flushMicrotasks();

    expect(env.badgeTexts).toContain("2");
    expect(env.badgeBgColors[env.badgeBgColors.length - 1]).toBe("#1E1F22");
  });
});
