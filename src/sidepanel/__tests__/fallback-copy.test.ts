import { describe, expect, it } from "bun:test";
import type { AnalysisResult } from "../../shared/types";
import { describeFallback } from "../fallback-copy";

function makeResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    video: {
      videoId: "vid1",
      title: "Sample Video",
      channelName: "Channel",
      durationText: "05:00",
      viewCountText: "10K views",
      videoUrl: "https://www.youtube.com/watch?v=vid1",
      isShorts: false,
    },
    intent: "summary",
    outputLang: "en",
    topicTag: "Tech",
    verdict: "CONFIRMED",
    directAnswer: "Summary text",
    keyMoments: [{ seconds: 0, timeLabel: "00:00", text: "Opening" }],
    transcriptSource: "youtube-captions",
    fallback: {
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: [],
    },
    ...overrides,
  };
}

describe("describeFallback", () => {
  it("explains missing captions with chapters clearly instead of raw 'metadata fallback'", () => {
    const info = describeFallback(
      makeResult({
        transcriptSource: "metadata-fallback",
        keyMoments: [
          { seconds: 0, timeLabel: "00:00", text: "Opening" },
          { seconds: 20, timeLabel: "00:20", text: "Specifications" },
        ],
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["No captions available — metadata fallback used"],
        },
      }),
    );

    expect(info.headline).toBe("Summarized from video chapters (no captions)");
    expect(info.items).toHaveLength(1);
    expect(info.items[0]?.category).toBe("Transcript");
    expect(info.items[0]?.message).toMatch(/didn't return captions.*creator's chapters/i);
    expect(info.showSettingsLink).toBe(false);
  });

  it("explains missing captions without chapters as title-only summary", () => {
    const info = describeFallback(
      makeResult({
        transcriptSource: "metadata-fallback",
        keyMoments: [],
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["No captions available — metadata fallback used"],
        },
      }),
    );

    expect(info.headline).toBe("Limited summary (no captions found)");
    expect(info.items[0]?.category).toBe("Transcript");
    expect(info.items[0]?.message).toMatch(/title only/i);
  });

  it("explains Built-in AI settings/API states and offers a Settings shortcut", () => {
    const disabled = describeFallback(
      makeResult({
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["Built-in AI disabled in settings"],
        },
      }),
    );
    expect(disabled.headline).toBe("Extractive highlights used");
    expect(disabled.items[0]?.category).toBe("Local AI");
    expect(disabled.items[0]?.message).toMatch(/turned off in Settings/i);
    expect(disabled.showSettingsLink).toBe(true);

    const unavailable = describeFallback(
      makeResult({
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["Browser Prompt API unavailable"],
        },
      }),
    );
    expect(unavailable.items[0]?.message).toMatch(/isn't available in this browser/i);
    expect(unavailable.showSettingsLink).toBe(true);

    const downloadable = describeFallback(
      makeResult({
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["Browser model download required"],
        },
      }),
    );
    expect(downloadable.items[0]?.message).toMatch(/needs to be downloaded/i);
    expect(downloadable.showSettingsLink).toBe(true);
  });

  it("explains open-jev verdict fallback including runtime error details", () => {
    const info = describeFallback(
      makeResult({
        fallback: {
          summarySource: "builtin-ai",
          verdictSource: "fallback",
          reasons: ["open-jev fallback verdict used (WebGPU context lost)"],
        },
      }),
    );

    expect(info.headline).toBe("Simplified verdict used");
    expect(info.items[0]?.category).toBe("Verdict");
    expect(info.items[0]?.message).toContain("WebGPU context lost");
    expect(info.items[0]?.message).toMatch(/rule-based verdict/i);
    expect(info.showSettingsLink).toBe(false);
  });

  it("handles unknown runtime AI errors cleanly", () => {
    const info = describeFallback(
      makeResult({
        fallback: {
          summarySource: "extractive",
          verdictSource: "open-jev",
          reasons: ["Prompt session timed out"],
        },
      }),
    );

    expect(info.headline).toBe("Extractive highlights used");
    expect(info.items[0]?.category).toBe("Local AI");
    expect(info.items[0]?.message).toContain("Prompt session timed out");
  });
});
