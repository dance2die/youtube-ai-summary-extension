import { describe, expect, it } from "bun:test";
import type { AnalysisResult, QueueJob } from "../../shared/types";
import {
  getAutoExpandCandidates,
  isReadyJob,
  sortQueueJobs,
} from "../queue-primitives";

function makeResult(videoId: string): AnalysisResult {
  return {
    video: {
      videoId,
      title: `Title ${videoId}`,
      channelName: "Channel",
      durationText: "5:00",
      viewCountText: "1K views",
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
      isShorts: false,
    },
    intent: "summary",
    outputLang: "en",
    topicTag: "Tech",
    verdict: "CONFIRMED",
    directAnswer: "Summary text",
    keyMoments: [],
    fallback: {
      summarySource: "extractive",
      verdictSource: "fallback",
      reasons: [],
    },
    transcriptSource: "youtube-captions",
  };
}

function makeJob(
  jobId: string,
  enqueuedAt: number,
  stage: QueueJob["stage"] = "ready",
  withResult = stage === "ready",
): QueueJob {
  const videoId = `vid-${jobId}`;
  return {
    jobId,
    enqueuedAt,
    stage,
    video: {
      videoId,
      title: `Video ${jobId}`,
      channelName: "Channel",
      durationText: "5:00",
      viewCountText: "1K views",
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
      isShorts: false,
    },
    ...(withResult ? { result: makeResult(videoId) } : {}),
    ...(stage === "failed" ? { error: "Failed to analyze" } : {}),
  };
}

describe("queue-primitives helpers", () => {
  describe("sortQueueJobs", () => {
    it("returns a shallow copy sorted ascending by enqueuedAt with deterministic jobId tie-breaking", () => {
      const input = [
        makeJob("c", 300),
        makeJob("b", 200),
        makeJob("a2", 200),
        makeJob("a1", 100),
      ];
      const sorted = sortQueueJobs(input);

      expect(sorted).not.toBe(input);
      expect(input.map((j) => j.jobId)).toEqual(["c", "b", "a2", "a1"]);
      expect(sorted.map((j) => j.jobId)).toEqual(["a1", "a2", "b", "c"]);
    });
  });

  describe("isReadyJob", () => {
    it("returns true only when stage is ready and result is present", () => {
      expect(isReadyJob(makeJob("r1", 100, "ready", true))).toBe(true);
      expect(isReadyJob(makeJob("r2", 100, "ready", false))).toBe(false);
      expect(isReadyJob(makeJob("f1", 100, "failed", false))).toBe(false);
      expect(isReadyJob(makeJob("q1", 100, "queued", false))).toBe(false);
      expect(isReadyJob(makeJob("a1", 100, "analyzing", false))).toBe(false);
    });
  });

  describe("getAutoExpandCandidates", () => {
    it("returns candidates below in ascending order then above in descending order", () => {
      const jobs = [
        makeJob("d", 400, "ready"),
        makeJob("b", 200, "ready"),
        makeJob("e", 500, "ready"),
        makeJob("a", 100, "ready"),
        makeJob("c", 300, "ready"),
      ];

      // Deleting middle card "c" -> below: d, e; above (nearest first): b, a
      expect(getAutoExpandCandidates(jobs, "c")).toEqual(["d", "e", "b", "a"]);

      // Deleting top card "a" -> below: b, c, d, e
      expect(getAutoExpandCandidates(jobs, "a")).toEqual(["b", "c", "d", "e"]);

      // Deleting bottom card "e" -> above (nearest first): d, c, b, a
      expect(getAutoExpandCandidates(jobs, "e")).toEqual(["d", "c", "b", "a"]);
    });

    it("preserves pending and failed job IDs in priority order for reconciliation-time filtering", () => {
      const jobs = [
        makeJob("a", 100, "ready"),
        makeJob("f", 200, "failed"),
        makeJob("p", 300, "analyzing"),
        makeJob("b", 400, "ready"),
      ];

      expect(getAutoExpandCandidates(jobs, "a")).toEqual(["f", "p", "b"]);
      expect(getAutoExpandCandidates(jobs, "b")).toEqual(["p", "f", "a"]);
    });

    it("returns empty array for empty lists, single-card lists, or unknown deletedJobId", () => {
      expect(getAutoExpandCandidates([], "a")).toEqual([]);
      expect(getAutoExpandCandidates([makeJob("a", 100)], "a")).toEqual([]);
      expect(
        getAutoExpandCandidates([makeJob("a", 100), makeJob("b", 200)], "missing"),
      ).toEqual([]);
    });
  });
});
