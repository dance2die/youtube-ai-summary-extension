import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type {
  ExtensionMessage,
  ExtensionSettings,
  PrefetchedYouTubeVideoData,
  TimestampBullet,
  TranscriptSegment,
  VideoMetadata,
} from "../../shared/types";

// --- Configurable mocks for leaf dependencies ---

let mockDecideImpl: (state: string, schema: Record<string, unknown>) => Promise<unknown> =
  async () => ({ verdict: { choice: "CONFIRMED" } });
let lastDecideSchema: Record<string, unknown> | null = null;

mock.module("open-jev", () => ({
  OpenJev: {
    load: async () => ({
      decide: async (state: string, schema: Record<string, unknown>) => {
        lastDecideSchema = schema;
        return mockDecideImpl(state, schema);
      },
    }),
  },
  choice: (prompt: string, options: string[]) => ({ kind: "choice", prompt, options }),
  score: (prompt: string, options: string[]) => ({ kind: "score", prompt, options }),
}));

let mockFetchVideoDataImpl: (
  videoId: string,
  preferredLang: "ko" | "en",
) => Promise<{ segments: TranscriptSegment[] | null; chapters: TimestampBullet[]; title?: string }> =
  async () => ({
    segments: [{ startSeconds: 5, endSeconds: 15, text: "The experiment actually worked." }],
    chapters: [],
  });

let mockClassifyTopicImpl: (title: string, transcriptText: string) => Promise<string> =
  async () => "Tech & Science";

let mockExtractAnswerImpl: (
  title: string,
  segments: TranscriptSegment[],
  intent: string,
  outputLang: string,
  chapters: TimestampBullet[],
) => { directAnswer: string; keyMoments: TimestampBullet[] } =
  () => ({
    directAnswer: "Extractive answer from captions.",
    keyMoments: [{ seconds: 5, timeLabel: "00:05", text: "The experiment actually worked." }],
  });

const callOrder: string[] = [];

mock.module("../caption-fetcher", () => ({
  fetchYouTubeVideoData: async (videoId: string, preferredLang: "ko" | "en") => {
    callOrder.push("fetchYouTubeVideoData");
    return mockFetchVideoDataImpl(videoId, preferredLang);
  },
}));

mock.module("../desert-ant", () => ({
  classifyTopicWithGist: async (title: string, transcriptText: string) => {
    callOrder.push("classifyTopicWithGist");
    return mockClassifyTopicImpl(title, transcriptText);
  },
  extractAnswerAndKeyMoments: (
    title: string,
    segments: TranscriptSegment[],
    intent: string,
    outputLang: string,
    chapters: TimestampBullet[],
  ) => {
    callOrder.push("extractAnswerAndKeyMoments");
    return mockExtractAnswerImpl(title, segments, intent, outputLang, chapters);
  },
}));

// Import modules under test after leaf mocks are registered
import { synthesizeWithBuiltInAI } from "../builtin-ai";
import { scoreWithJev } from "../jev-scorer";
import { analyzeVideoPipeline } from "../pipeline";

const SAMPLE_VIDEO: VideoMetadata = {
  videoId: "abc123XYZ00",
  title: "Did the experiment actually work?",
  channelName: "Science Lab",
  durationText: "10:15",
  viewCountText: "120K views",
  videoUrl: "https://www.youtube.com/watch?v=abc123XYZ00",
  isShorts: false,
};

const DEFAULT_SETTINGS: ExtensionSettings = {
  useBuiltInAI: true,
  maxSavedSummaries: 20,
  allowMultiExpand: false,
  autoExpandNextOnDelete: true,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = globalThis as any;
let savedLanguageModel: unknown;
let savedAi: unknown;
let savedChrome: unknown;

beforeEach(() => {
  savedLanguageModel = g.LanguageModel;
  savedAi = g.ai;
  savedChrome = g.chrome;
  delete g.LanguageModel;
  delete g.ai;

  callOrder.length = 0;
  lastDecideSchema = null;

  mockDecideImpl = async () => ({ verdict: { choice: "CONFIRMED" } });
  mockFetchVideoDataImpl = async () => ({
    segments: [{ startSeconds: 5, endSeconds: 15, text: "The experiment actually worked." }],
    chapters: [],
  });
  mockClassifyTopicImpl = async () => "Tech & Science";
  mockExtractAnswerImpl = () => ({
    directAnswer: "Extractive answer from captions.",
    keyMoments: [{ seconds: 5, timeLabel: "00:05", text: "The experiment actually worked." }],
  });
});

afterEach(() => {
  if (savedLanguageModel === undefined) delete g.LanguageModel;
  else g.LanguageModel = savedLanguageModel;

  if (savedAi === undefined) delete g.ai;
  else g.ai = savedAi;

  if (savedChrome === undefined) delete g.chrome;
  else g.chrome = savedChrome;
});

describe("synthesizeWithBuiltInAI", () => {
  const baseParams = {
    title: SAMPLE_VIDEO.title,
    transcriptSnippet: "The experiment worked on the second try.",
    intent: "answer" as const,
    outputLang: "en" as const,
  };

  it("returns unavailable reason when Browser Prompt API is missing", async () => {
    const res = await synthesizeWithBuiltInAI(baseParams);
    expect(res).toEqual({
      text: null,
      reason: "Browser Prompt API unavailable",
    });
  });

  it("returns downloadable reason when model download is required", async () => {
    g.LanguageModel = {
      availability: async () => "downloadable",
    };
    const res = await synthesizeWithBuiltInAI(baseParams);
    expect(res).toEqual({
      text: null,
      reason: "Browser model download required",
    });
  });

  it("returns downloading reason when model is currently downloading", async () => {
    g.LanguageModel = {
      availability: async () => "downloading",
    };
    const res = await synthesizeWithBuiltInAI(baseParams);
    expect(res).toEqual({
      text: null,
      reason: "Browser model downloading",
    });
  });

  it("returns synthesized text with no reason when available and prompt succeeds", async () => {
    const destroyMock = mock(() => {});
    g.LanguageModel = {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => "  Yes, it worked on the second try.  ",
        destroy: destroyMock,
      }),
    };
    const res = await synthesizeWithBuiltInAI(baseParams);
    expect(res).toEqual({
      text: "Yes, it worked on the second try.",
    });
    expect(res.reason).toBeUndefined();
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });

  it("returns runtime error message as reason when prompt throws", async () => {
    const destroyMock = mock(() => {});
    g.LanguageModel = {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => {
          throw new Error("Prompt session timed out");
        },
        destroy: destroyMock,
      }),
    };
    const res = await synthesizeWithBuiltInAI(baseParams);
    expect(res.text).toBeNull();
    expect(res.reason).toContain("Prompt session timed out");
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });
});

describe("scoreWithJev", () => {
  it("omits baitLevel from decide() schema, omits baitScore from result, and returns open-jev verdictSource", async () => {
    mockDecideImpl = async () => ({ verdict: { choice: "EXAGGERATED" } });

    const res = await scoreWithJev(SAMPLE_VIDEO.title, "It partially worked.", "answer");

    expect(lastDecideSchema).not.toBeNull();
    expect(Object.keys(lastDecideSchema!)).toEqual(["verdict"]);
    expect("baitLevel" in lastDecideSchema!).toBe(false);

    expect(res).toEqual({
      verdict: "EXAGGERATED",
      verdictSource: "open-jev",
    });
    expect("baitScore" in res).toBe(false);
  });

  it("returns fallback verdictSource and fallbackReason when decisions.verdict.choice is falsy", async () => {
    mockDecideImpl = async () => ({ verdict: { choice: "" } });

    const res = await scoreWithJev(SAMPLE_VIDEO.title, "It partially worked.", "answer");

    expect(res.verdictSource).toBe("fallback");
    expect(res.verdict).toBe("EXAGGERATED");
    expect(res.fallbackReason).toBeTruthy();
    expect("baitScore" in res).toBe(false);
  });

  it("returns fallback verdictSource and fallbackReason when open-jev throws", async () => {
    mockDecideImpl = async () => {
      throw new Error("WebGPU context lost");
    };

    const res = await scoreWithJev("Why you need to see this", "Reveal here.", "why");

    expect(res.verdictSource).toBe("fallback");
    expect(res.verdict).toBe("SPOILER");
    expect(res.fallbackReason).toBeTruthy();
    expect("baitScore" in res).toBe(false);
  });
});

describe("analyzeVideoPipeline", () => {
  it("fills a missing title from the player response and classifies/prompts with it", async () => {
    const fetchLangs: string[] = [];
    const titlesSeen: string[] = [];
    mockFetchVideoDataImpl = async (_videoId, lang) => {
      fetchLangs.push(lang);
      return {
        segments: [{ startSeconds: 5, endSeconds: 15, text: "It worked." }],
        chapters: [],
        title: "Did the experiment actually work?",
      };
    };
    mockClassifyTopicImpl = async (title) => {
      titlesSeen.push(title);
      return "Tech";
    };

    const result = await analyzeVideoPipeline(
      { ...SAMPLE_VIDEO, title: "" },
      { useBuiltInAI: false, maxSavedSummaries: 20, allowMultiExpand: false, autoExpandNextOnDelete: true },
    );

    expect(result.video.title).toBe("Did the experiment actually work?");
    expect(result.intent).toBe("answer");
    expect(result.outputLang).toBe("en");
    expect(titlesSeen).toEqual(["Did the experiment actually work?"]);
    // English title: no second fetch needed
    expect(fetchLangs).toEqual(["en"]);
  });

  it("re-fetches captions in Korean when a recovered title turns out to be Korean", async () => {
    const fetchLangs: string[] = [];
    mockFetchVideoDataImpl = async (_videoId, lang) => {
      fetchLangs.push(lang);
      return {
        segments: [{ startSeconds: 5, endSeconds: 15, text: lang === "ko" ? "한국어 자막" : "English captions" }],
        chapters: [],
        title: "일본은 경로까지 공개하는데 왜 우리는 공개 못합니까?",
      };
    };

    const result = await analyzeVideoPipeline(
      { ...SAMPLE_VIDEO, title: "" },
      { useBuiltInAI: false, maxSavedSummaries: 20, allowMultiExpand: false, autoExpandNextOnDelete: true },
    );

    expect(fetchLangs).toEqual(["en", "ko"]);
    expect(result.outputLang).toBe("ko");
    expect(result.video.title).toBe("일본은 경로까지 공개하는데 왜 우리는 공개 못합니까?");
  });

  it("keeps the page-provided title even if the player response has a different one", async () => {
    mockFetchVideoDataImpl = async () => ({
      segments: [{ startSeconds: 5, endSeconds: 15, text: "It worked." }],
      chapters: [],
      title: "Player Title",
    });
    const result = await analyzeVideoPipeline(SAMPLE_VIDEO, {
      useBuiltInAI: false,
      maxSavedSummaries: 20,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });
    expect(result.video.title).toBe(SAMPLE_VIDEO.title);
  });
  it("emits onProgress('fetching') before fetchYouTubeVideoData and onProgress('analyzing') before Desert Ant / AI / open-jev", async () => {
    g.LanguageModel = {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => "Yes, it worked.",
        destroy: () => {},
      }),
    };

    const stages: Array<"fetching" | "analyzing"> = [];
    const result = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS, (stage) => {
      stages.push(stage);
      callOrder.push(`progress:${stage}`);
    });

    expect(stages).toEqual(["fetching", "analyzing"]);
    expect(callOrder.indexOf("progress:fetching")).toBeLessThan(
      callOrder.indexOf("fetchYouTubeVideoData"),
    );
    expect(callOrder.indexOf("fetchYouTubeVideoData")).toBeLessThan(
      callOrder.indexOf("progress:analyzing"),
    );
    expect(callOrder.indexOf("progress:analyzing")).toBeLessThan(
      callOrder.indexOf("classifyTopicWithGist"),
    );

    expect(result.fallback).toEqual({
      summarySource: "builtin-ai",
      verdictSource: "open-jev",
      reasons: [],
    });
    expect("usedBuiltInAI" in result).toBe(false);
    expect("baitScore" in result).toBe(false);
    expect(result.directAnswer).toBe("Yes, it worked.");
  });

  it("records fallback reason when Built-in AI is disabled in settings", async () => {
    const result = await analyzeVideoPipeline(SAMPLE_VIDEO, {
      useBuiltInAI: false,
      maxSavedSummaries: 20,
      allowMultiExpand: false,
      autoExpandNextOnDelete: true,
    });

    expect(result.fallback).toEqual({
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: ["Built-in AI disabled in settings"],
    });
    expect("usedBuiltInAI" in result).toBe(false);
    expect("baitScore" in result).toBe(false);
    expect(result.directAnswer).toBe("Extractive answer from captions.");
  });

  it("records fallback reason when Built-in AI is unavailable or downloadable", async () => {
    // Unavailable
    const unavailableRes = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS);
    expect(unavailableRes.fallback).toEqual({
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: ["Browser Prompt API unavailable"],
    });
    expect("usedBuiltInAI" in unavailableRes).toBe(false);

    // Downloadable
    g.LanguageModel = {
      availability: async () => "downloadable",
    };
    const downloadableRes = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS);
    expect(downloadableRes.fallback).toEqual({
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: ["Browser model download required"],
    });
    expect("usedBuiltInAI" in downloadableRes).toBe(false);
  });

  it("records metadata-fallback reason when captions are missing", async () => {
    mockFetchVideoDataImpl = async () => ({ segments: null, chapters: [] });

    const result = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS);

    expect(result.transcriptSource).toBe("metadata-fallback");
    expect(result.fallback?.summarySource).toBe("extractive");
    expect(result.fallback?.reasons).toContain("No captions available — metadata fallback used");
  });

  it("records open-jev fallback reason for both thrown errors and falsy choice", async () => {
    g.LanguageModel = {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => "Synthesized answer.",
        destroy: () => {},
      }),
    };

    // Thrown error
    mockDecideImpl = async () => {
      throw new Error("ONNX runtime failure");
    };
    const thrownRes = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS);
    expect(thrownRes.fallback?.summarySource).toBe("builtin-ai");
    expect(thrownRes.fallback?.verdictSource).toBe("fallback");
    expect(thrownRes.fallback?.reasons.length).toBe(1);

    // Falsy choice
    mockDecideImpl = async () => ({ verdict: { choice: undefined } });
    const falsyRes = await analyzeVideoPipeline(SAMPLE_VIDEO, DEFAULT_SETTINGS);
    expect(falsyRes.fallback?.summarySource).toBe("builtin-ai");
    expect(falsyRes.fallback?.verdictSource).toBe("fallback");
    expect(falsyRes.fallback?.reasons.length).toBe(1);
  });

  it("uses prefetchedVideoData segments and chapters directly without calling fetchYouTubeVideoData", async () => {
    const prefetched: PrefetchedYouTubeVideoData = {
      segments: [
        { startSeconds: 12, endSeconds: 20, text: "Prefetched transcript line." },
      ],
      chapters: [
        { seconds: 0, timeLabel: "00:00", text: "Intro" },
        { seconds: 12, timeLabel: "00:12", text: "Result" },
      ],
      title: "Prefetched Title",
    };

    let fetchCalls = 0;
    mockFetchVideoDataImpl = async () => {
      fetchCalls += 1;
      throw new Error("fetchYouTubeVideoData should not be called");
    };

    let seenTranscriptText = "";
    mockClassifyTopicImpl = async (_title, transcriptText) => {
      seenTranscriptText = transcriptText;
      return "Tech & Science";
    };

    let seenSegments: TranscriptSegment[] = [];
    let seenChapters: TimestampBullet[] = [];
    mockExtractAnswerImpl = (_title, segments, _intent, _outputLang, chapters) => {
      seenSegments = segments;
      seenChapters = chapters;
      return {
        directAnswer: "Answer from prefetched segments.",
        keyMoments: chapters,
      };
    };

    const result = await analyzeVideoPipeline(
      SAMPLE_VIDEO,
      { useBuiltInAI: false, maxSavedSummaries: 20, allowMultiExpand: false, autoExpandNextOnDelete: true },
      undefined,
      prefetched,
    );

    expect(fetchCalls).toBe(0);
    expect(callOrder).not.toContain("fetchYouTubeVideoData");
    expect(result.transcriptSource).toBe("youtube-captions");
    expect(result.fallback.reasons).not.toContain(
      "No captions available — metadata fallback used",
    );
    expect(seenTranscriptText).toBe("Prefetched transcript line.");
    expect(seenSegments).toEqual(prefetched.segments!);
    expect(seenChapters).toEqual(prefetched.chapters);
    // Page-provided title is preserved
    expect(result.video.title).toBe(SAMPLE_VIDEO.title);
  });

  it("recovers missing title from prefetchedVideoData without calling fetchYouTubeVideoData", async () => {
    const prefetched: PrefetchedYouTubeVideoData = {
      segments: [{ startSeconds: 5, endSeconds: 15, text: "한국어 자막입니다." }],
      chapters: [],
      title: "일본은 경로까지 공개하는데 왜 우리는 공개 못합니까?",
    };

    let fetchCalls = 0;
    mockFetchVideoDataImpl = async () => {
      fetchCalls += 1;
      throw new Error("fetchYouTubeVideoData should not be called");
    };

    const titlesSeen: string[] = [];
    mockClassifyTopicImpl = async (title) => {
      titlesSeen.push(title);
      return "News";
    };

    const result = await analyzeVideoPipeline(
      { ...SAMPLE_VIDEO, title: "" },
      { useBuiltInAI: false, maxSavedSummaries: 20, allowMultiExpand: false, autoExpandNextOnDelete: true },
      undefined,
      prefetched,
    );

    expect(fetchCalls).toBe(0);
    expect(result.transcriptSource).toBe("youtube-captions");
    expect(result.video.title).toBe(prefetched.title!);
    expect(result.outputLang).toBe("ko");
    expect(titlesSeen).toEqual([prefetched.title!]);
  });

  it("falls back to fetchYouTubeVideoData when prefetchedVideoData is absent or has null/empty segments", async () => {
    const cases: Array<PrefetchedYouTubeVideoData | undefined> = [
      undefined,
      { segments: null, chapters: [] },
      { segments: [], chapters: [] },
    ];

    for (const prefetched of cases) {
      callOrder.length = 0;
      let fetchCalls = 0;
      mockFetchVideoDataImpl = async () => {
        fetchCalls += 1;
        return {
          segments: [{ startSeconds: 1, endSeconds: 5, text: "Fetched fallback segment." }],
          chapters: [],
        };
      };

      const result = await analyzeVideoPipeline(
        SAMPLE_VIDEO,
        { useBuiltInAI: false, maxSavedSummaries: 20, allowMultiExpand: false, autoExpandNextOnDelete: true },
        undefined,
        prefetched,
      );

      expect(fetchCalls).toBe(1);
      expect(callOrder).toContain("fetchYouTubeVideoData");
      expect(result.transcriptSource).toBe("youtube-captions");
    }
  });
});

describe("entrypoints/offscreen/main.ts message handler", () => {
  type ListenerFn = (
    message: ExtensionMessage,
    sender: unknown,
    sendResponse: (response: ExtensionMessage) => void,
  ) => boolean;

  let registeredListener: ListenerFn | null = null;
  let sentMessages: ExtensionMessage[] = [];

  async function loadOffscreenListener(): Promise<ListenerFn> {
    if (registeredListener) return registeredListener;

    g.chrome = {
      runtime: {
        onMessage: {
          addListener: (fn: ListenerFn) => {
            registeredListener = fn;
          },
        },
        sendMessage: (msg: ExtensionMessage) => {
          sentMessages.push(msg);
          return Promise.resolve();
        },
      },
    };

    await import("../../../entrypoints/offscreen/main");
    if (!registeredListener) {
      throw new Error("Expected offscreen main.ts to register chrome.runtime.onMessage listener");
    }
    return registeredListener;
  }

  beforeEach(() => {
    sentMessages = [];
  });

  it("emits fire-and-forget ANALYSIS_PROGRESS with jobId and responds with ANALYSIS_RESULT containing jobId", async () => {
    const listener = await loadOffscreenListener();
    g.chrome = {
      runtime: {
        onMessage: { addListener: () => {} },
        sendMessage: (msg: ExtensionMessage) => {
          sentMessages.push(msg);
          return Promise.resolve();
        },
      },
    };

    const response = await new Promise<ExtensionMessage>((resolve) => {
      const keepOpen = listener(
        {
          type: "RUN_OFFSCREEN_ANALYSIS",
          jobId: "job-42",
          video: SAMPLE_VIDEO,
          settings: DEFAULT_SETTINGS,
        },
        {},
        resolve,
      );
      expect(keepOpen).toBe(true);
    });

    expect(sentMessages).toEqual([
      { type: "ANALYSIS_PROGRESS", jobId: "job-42", stage: "fetching" },
      { type: "ANALYSIS_PROGRESS", jobId: "job-42", stage: "analyzing" },
    ]);

    expect(response.type).toBe("ANALYSIS_RESULT");
    if (response.type === "ANALYSIS_RESULT") {
      expect(response.jobId).toBe("job-42");
      expect(response.result.video.videoId).toBe(SAMPLE_VIDEO.videoId);
      expect(response.result.fallback).toBeDefined();
    }
  });

  it("responds with ANALYSIS_ERROR containing jobId when pipeline throws", async () => {
    const listener = await loadOffscreenListener();
    g.chrome = {
      runtime: {
        onMessage: { addListener: () => {} },
        sendMessage: (msg: ExtensionMessage) => {
          sentMessages.push(msg);
          return Promise.resolve();
        },
      },
    };

    mockFetchVideoDataImpl = async () => {
      throw new Error("Network offline");
    };

    const response = await new Promise<ExtensionMessage>((resolve) => {
      const keepOpen = listener(
        {
          type: "RUN_OFFSCREEN_ANALYSIS",
          jobId: "job-99",
          video: SAMPLE_VIDEO,
          settings: DEFAULT_SETTINGS,
        },
        {},
        resolve,
      );
      expect(keepOpen).toBe(true);
    });

    expect(sentMessages).toEqual([
      { type: "ANALYSIS_PROGRESS", jobId: "job-99", stage: "fetching" },
    ]);

    expect(response).toEqual({
      type: "ANALYSIS_ERROR",
      jobId: "job-99",
      error: "Network offline",
    });
  });
});
