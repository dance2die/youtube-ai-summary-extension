import { afterEach, describe, expect, it } from "bun:test";
import {
  SESSION_QUEUE_STORAGE_KEY,
  activateJob,
  clearSessionQueue,
  completeJob,
  deleteJob,
  enqueueJob,
  failJob,
  getNextQueuedJob,
  getPendingCount,
  getSessionQueue,
  markJobStage,
  trimTerminalJobs,
} from "../queue-store";
import type { AnalysisResult, SessionQueueState, VideoMetadata } from "../types";

const originalChrome = (globalThis as { chrome?: unknown }).chrome;

function installSessionStorageMock(initial?: SessionQueueState) {
  const store: Record<string, unknown> = {};
  if (initial !== undefined) {
    store[SESSION_QUEUE_STORAGE_KEY] = initial;
  }
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      session: {
        async get(key: string) {
          return { [key]: store[key] };
        },
        async set(items: Record<string, unknown>) {
          Object.assign(store, items);
        },
      },
    },
  };
  return store;
}

function makeVideo(id: string, title = `Video ${id}`): VideoMetadata {
  return {
    videoId: id,
    title,
    channelName: "Test Channel",
    durationText: "5:00",
    viewCountText: "10K views",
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
    directAnswer: "Summary text",
    keyMoments: [{ seconds: 10, timeLabel: "0:10", text: "Key point" }],
    fallback: {
      summarySource: "extractive",
      verdictSource: "open-jev",
      reasons: ["Built-in AI disabled in settings"],
    },
    transcriptSource: "youtube-captions",
  };
}

afterEach(() => {
  if (originalChrome === undefined) {
    delete (globalThis as { chrome?: unknown }).chrome;
  } else {
    (globalThis as { chrome?: unknown }).chrome = originalChrome;
  }
});

describe("queue-store (chrome.storage.session)", () => {
  it("returns empty queue state when session storage is empty or unavailable", async () => {
    delete (globalThis as { chrome?: unknown }).chrome;
    expect(await getSessionQueue()).toEqual({ jobs: [], activeJobId: null });

    installSessionStorageMock();
    expect(await getSessionQueue()).toEqual({ jobs: [], activeJobId: null });
  });

  it("enqueues videos in FIFO order and blocks active/queued/ready duplicates", async () => {
    installSessionStorageMock();

    const first = await enqueueJob(makeVideo("vidA"));
    expect(first.status).toBe("queued");
    expect(first.job?.stage).toBe("queued");

    const second = await enqueueJob(makeVideo("vidB"));
    expect(second.status).toBe("queued");

    // Duplicate while queued
    const dupQueued = await enqueueJob(makeVideo("vidA"));
    expect(dupQueued.status).toBe("duplicate-queued");
    expect(dupQueued.state.jobs).toHaveLength(2);
    expect(dupQueued.state.jobs.map((j) => j.video.videoId)).toEqual(["vidA", "vidB"]);

    // Duplicate while fetching / analyzing
    const activeJobId = first.job!.jobId;
    await activateJob(activeJobId);
    expect((await enqueueJob(makeVideo("vidA"))).status).toBe("duplicate-queued");

    await markJobStage(activeJobId, "analyzing");
    expect((await enqueueJob(makeVideo("vidA"))).status).toBe("duplicate-queued");

    // Duplicate while ready
    await completeJob(activeJobId, makeResult(makeVideo("vidA")), 100);
    const dupReady = await enqueueJob(makeVideo("vidA"));
    expect(dupReady.status).toBe("duplicate-ready");
    expect(dupReady.state.jobs).toHaveLength(2);
  });

  it("replaces a failed duplicate with a fresh queued job at the end", async () => {
    installSessionStorageMock();

    const a = await enqueueJob(makeVideo("vidA"));
    await enqueueJob(makeVideo("vidB"));
    await activateJob(a.job!.jobId);
    await failJob(a.job!.jobId, "Network error", 100);

    const reQueued = await enqueueJob(makeVideo("vidA", "Video A retry"));
    expect(reQueued.status).toBe("queued");
    expect(reQueued.job?.jobId).not.toBe(a.job!.jobId);
    expect(reQueued.state.jobs.map((j) => j.video.videoId)).toEqual(["vidB", "vidA"]);
    expect(reQueued.state.jobs[1]?.stage).toBe("queued");
    expect(reQueued.state.jobs[1]?.error).toBeUndefined();
  });

  it("fills an empty job title from the analysis result on completion, but never overwrites a known title", async () => {
    installSessionStorageMock();

    const untitled = await enqueueJob(makeVideo("vidA", ""));
    await activateJob(untitled.job!.jobId);
    const afterA = await completeJob(
      untitled.job!.jobId,
      makeResult(makeVideo("vidA", "Recovered Title")),
      100,
    );
    expect(afterA.jobs.find((j) => j.video.videoId === "vidA")?.video.title).toBe("Recovered Title");

    const titled = await enqueueJob(makeVideo("vidB", "Page Title"));
    await activateJob(titled.job!.jobId);
    const afterB = await completeJob(
      titled.job!.jobId,
      makeResult(makeVideo("vidB", "Player Title")),
      100,
    );
    expect(afterB.jobs.find((j) => j.video.videoId === "vidB")?.video.title).toBe("Page Title");
  });

  it("guards markJobStage, completeJob, and failJob against stale jobIds", async () => {
    installSessionStorageMock();

    const a = await enqueueJob(makeVideo("vidA"));
    const jobId = a.job!.jobId;
    await activateJob(jobId);

    // Clear session while job is running
    await clearSessionQueue();

    // Late events from the cleared job must be no-ops
    const afterStage = await markJobStage(jobId, "analyzing");
    expect(afterStage).toEqual({ jobs: [], activeJobId: null });

    const afterComplete = await completeJob(jobId, makeResult(makeVideo("vidA")), 100);
    expect(afterComplete).toEqual({ jobs: [], activeJobId: null });

    const afterFail = await failJob(jobId, "Late failure", 100);
    expect(afterFail).toEqual({ jobs: [], activeJobId: null });
  });

  it("evicts oldest terminal jobs by completedAt without evicting active/queued jobs", () => {
    const state: SessionQueueState = {
      activeJobId: "active-1",
      jobs: [
        {
          jobId: "r-old",
          video: makeVideo("1"),
          stage: "ready",
          enqueuedAt: 1,
          completedAt: 100,
        },
        {
          jobId: "f-mid",
          video: makeVideo("2"),
          stage: "failed",
          enqueuedAt: 2,
          completedAt: 200,
          error: "boom",
        },
        {
          jobId: "r-new",
          video: makeVideo("3"),
          stage: "ready",
          enqueuedAt: 3,
          completedAt: 300,
        },
        {
          jobId: "active-1",
          video: makeVideo("4"),
          stage: "analyzing",
          enqueuedAt: 4,
        },
        {
          jobId: "queued-1",
          video: makeVideo("5"),
          stage: "queued",
          enqueuedAt: 5,
        },
      ],
    };

    const trimmed = trimTerminalJobs(state, 1);
    expect(trimmed.jobs.map((j) => j.jobId)).toEqual(["r-new", "active-1", "queued-1"]);
    expect(trimmed.activeJobId).toBe("active-1");
  });

  it("deletes terminal (ready/failed) jobs and ignores unknown jobIds", async () => {
    installSessionStorageMock();

    const a = await enqueueJob(makeVideo("vidA"));
    const b = await enqueueJob(makeVideo("vidB"));
    const c = await enqueueJob(makeVideo("vidC"));

    await activateJob(a.job!.jobId);
    await completeJob(a.job!.jobId, makeResult(makeVideo("vidA")), 100);
    await activateJob(b.job!.jobId);

    // Unknown jobId is a no-op
    const afterUnknown = await deleteJob("non-existent");
    expect(afterUnknown.jobs.map((j) => j.jobId)).toEqual([
      a.job!.jobId,
      b.job!.jobId,
      c.job!.jobId,
    ]);

    // Deleting ready (a) succeeds
    const afterDeleteReady = await deleteJob(a.job!.jobId);
    expect(afterDeleteReady.jobs.map((j) => j.jobId)).toEqual([b.job!.jobId, c.job!.jobId]);
    expect(afterDeleteReady.activeJobId).toBe(b.job!.jobId);

    // Fail b, then delete failed (b) succeeds
    await failJob(b.job!.jobId, "err", 100);
    const afterDeleteFailed = await deleteJob(b.job!.jobId);
    expect(afterDeleteFailed.jobs.map((j) => j.jobId)).toEqual([c.job!.jobId]);
  });

  it("deletes a queued job without disturbing activeJobId", async () => {
    installSessionStorageMock();

    const a = await enqueueJob(makeVideo("vidA"));
    const b = await enqueueJob(makeVideo("vidB"));
    const c = await enqueueJob(makeVideo("vidC"));

    await activateJob(a.job!.jobId);

    const afterDeleteQueued = await deleteJob(b.job!.jobId);
    expect(afterDeleteQueued.jobs.map((j) => j.jobId)).toEqual([a.job!.jobId, c.job!.jobId]);
    expect(afterDeleteQueued.activeJobId).toBe(a.job!.jobId);

    const persisted = await getSessionQueue();
    expect(persisted).toEqual(afterDeleteQueued);
  });

  it("deletes an active fetching or analyzing job, clears activeJobId, and ignores stale updates", async () => {
    installSessionStorageMock();

    // Active fetching job
    const a = await enqueueJob(makeVideo("vidA"));
    const b = await enqueueJob(makeVideo("vidB"));
    const jobA = a.job!.jobId;
    const jobB = b.job!.jobId;

    await activateJob(jobA);
    const afterDeleteFetching = await deleteJob(jobA);
    expect(afterDeleteFetching.jobs.map((j) => j.jobId)).toEqual([jobB]);
    expect(afterDeleteFetching.activeJobId).toBeNull();

    // Subsequent stale updates for deleted fetching job must be no-ops
    expect(await markJobStage(jobA, "analyzing")).toEqual(afterDeleteFetching);
    expect(await completeJob(jobA, makeResult(makeVideo("vidA")), 100)).toEqual(
      afterDeleteFetching,
    );
    expect(await failJob(jobA, "late error", 100)).toEqual(afterDeleteFetching);

    // Active analyzing job
    await activateJob(jobB);
    await markJobStage(jobB, "analyzing");
    const afterDeleteAnalyzing = await deleteJob(jobB);
    expect(afterDeleteAnalyzing).toEqual({ jobs: [], activeJobId: null });

    // Subsequent stale updates for deleted analyzing job must be no-ops
    expect(await markJobStage(jobB, "fetching")).toEqual({ jobs: [], activeJobId: null });
    expect(await completeJob(jobB, makeResult(makeVideo("vidB")), 100)).toEqual({
      jobs: [],
      activeJobId: null,
    });
    expect(await failJob(jobB, "late error", 100)).toEqual({ jobs: [], activeJobId: null });
  });

  it("computes getNextQueuedJob and getPendingCount accurately", async () => {
    installSessionStorageMock();

    const a = await enqueueJob(makeVideo("vidA"));
    const b = await enqueueJob(makeVideo("vidB"));
    const c = await enqueueJob(makeVideo("vidC"));

    let state = await getSessionQueue();
    expect(getPendingCount(state)).toBe(3);
    expect(getNextQueuedJob(state)?.jobId).toBe(a.job!.jobId);

    state = await activateJob(a.job!.jobId);
    expect(getPendingCount(state)).toBe(3);
    expect(getNextQueuedJob(state)?.jobId).toBe(b.job!.jobId);

    state = await completeJob(a.job!.jobId, makeResult(makeVideo("vidA")), 100);
    expect(getPendingCount(state)).toBe(2);
    expect(getNextQueuedJob(state)?.jobId).toBe(b.job!.jobId);

    state = await activateJob(b.job!.jobId);
    state = await failJob(b.job!.jobId, "failed", 100);
    expect(getPendingCount(state)).toBe(1);
    expect(getNextQueuedJob(state)?.jobId).toBe(c.job!.jobId);
  });
});
