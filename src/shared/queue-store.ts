import { clampMaxSavedSummaries } from "./storage";
import type {
  AnalysisResult,
  EnqueueStatus,
  JobStage,
  QueueJob,
  SessionQueueState,
  VideoMetadata,
} from "./types";

export const SESSION_QUEUE_STORAGE_KEY = "ytAiSessionQueue";

export const EMPTY_SESSION_QUEUE: SessionQueueState = {
  jobs: [],
  activeJobId: null,
};

function isTerminalStage(stage: JobStage): boolean {
  return stage === "ready" || stage === "failed";
}

function isPendingStage(stage: JobStage): boolean {
  return stage === "queued" || stage === "fetching" || stage === "analyzing";
}

function createJobId(videoId: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${videoId}-${crypto.randomUUID()}`;
  }
  return `${videoId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function persistSessionQueue(state: SessionQueueState): Promise<SessionQueueState> {
  if (typeof chrome !== "undefined" && chrome.storage?.session) {
    await chrome.storage.session.set({ [SESSION_QUEUE_STORAGE_KEY]: state });
  }
  return state;
}

export async function getSessionQueue(): Promise<SessionQueueState> {
  if (typeof chrome === "undefined" || !chrome.storage?.session) {
    return { jobs: [], activeJobId: null };
  }
  const data = await chrome.storage.session.get(SESSION_QUEUE_STORAGE_KEY);
  const raw = data[SESSION_QUEUE_STORAGE_KEY] as Partial<SessionQueueState> | undefined;
  if (!raw || !Array.isArray(raw.jobs)) {
    return { jobs: [], activeJobId: null };
  }
  return {
    jobs: raw.jobs,
    activeJobId: typeof raw.activeJobId === "string" ? raw.activeJobId : null,
  };
}

export function trimTerminalJobs(
  state: SessionQueueState,
  maxSavedSummaries: number,
): SessionQueueState {
  const cap = clampMaxSavedSummaries(maxSavedSummaries);
  const terminalJobs = state.jobs.filter((job) => isTerminalStage(job.stage));
  if (terminalJobs.length <= cap) {
    return state;
  }

  const sortedOldestFirst = [...terminalJobs].sort((a, b) => {
    const aTime = a.completedAt ?? a.enqueuedAt;
    const bTime = b.completedAt ?? b.enqueuedAt;
    return aTime - bTime;
  });

  const evictCount = terminalJobs.length - cap;
  const evictedIds = new Set(sortedOldestFirst.slice(0, evictCount).map((job) => job.jobId));

  return {
    ...state,
    jobs: state.jobs.filter((job) => !evictedIds.has(job.jobId)),
  };
}

export function getNextQueuedJob(state: SessionQueueState): QueueJob | null {
  return state.jobs.find((job) => job.stage === "queued") ?? null;
}

export function getPendingCount(state: SessionQueueState): number {
  return state.jobs.filter((job) => isPendingStage(job.stage)).length;
}

export async function enqueueJob(video: VideoMetadata): Promise<{
  status: EnqueueStatus;
  job?: QueueJob;
  state: SessionQueueState;
}> {
  const state = await getSessionQueue();
  const existing = state.jobs.find((job) => job.video.videoId === video.videoId);

  if (existing) {
    if (isPendingStage(existing.stage)) {
      return { status: "duplicate-queued", state };
    }
    if (existing.stage === "ready") {
      return { status: "duplicate-ready", state };
    }
  }

  // Replace failed duplicate (if any) and append a fresh queued job in FIFO order.
  const remainingJobs = existing
    ? state.jobs.filter((job) => job.jobId !== existing.jobId)
    : state.jobs;

  const job: QueueJob = {
    jobId: createJobId(video.videoId),
    video,
    stage: "queued",
    enqueuedAt: Date.now(),
  };

  const nextState: SessionQueueState = {
    ...state,
    jobs: [...remainingJobs, job],
  };

  await persistSessionQueue(nextState);
  return { status: "queued", job, state: nextState };
}

export async function activateJob(jobId: string): Promise<SessionQueueState> {
  const state = await getSessionQueue();
  if (state.activeJobId !== null) {
    return state;
  }
  const target = state.jobs.find((job) => job.jobId === jobId && job.stage === "queued");
  if (!target) {
    return state;
  }

  const nextState: SessionQueueState = {
    activeJobId: jobId,
    jobs: state.jobs.map((job) =>
      job.jobId === jobId ? { ...job, stage: "fetching" } : job,
    ),
  };

  return persistSessionQueue(nextState);
}

export async function markJobStage(
  jobId: string,
  stage: "fetching" | "analyzing",
): Promise<SessionQueueState> {
  const state = await getSessionQueue();
  if (state.activeJobId !== jobId) {
    return state;
  }

  const nextState: SessionQueueState = {
    ...state,
    jobs: state.jobs.map((job) => (job.jobId === jobId ? { ...job, stage } : job)),
  };

  return persistSessionQueue(nextState);
}

export async function completeJob(
  jobId: string,
  result: AnalysisResult,
  maxSavedSummaries: number,
): Promise<SessionQueueState> {
  const state = await getSessionQueue();
  if (state.activeJobId !== jobId) {
    return state;
  }

  const updated: SessionQueueState = {
    activeJobId: null,
    jobs: state.jobs.map((job) =>
      job.jobId === jobId
        ? {
            ...job,
            // Fill an unknown title from the analysis; never overwrite a known one
            video: job.video.title.trim()
              ? job.video
              : { ...job.video, title: result.video.title },
            stage: "ready",
            completedAt: Date.now(),
            result,
            error: undefined,
          }
        : job,
    ),
  };

  return persistSessionQueue(trimTerminalJobs(updated, maxSavedSummaries));
}

export async function failJob(
  jobId: string,
  error: string,
  maxSavedSummaries: number,
): Promise<SessionQueueState> {
  const state = await getSessionQueue();
  if (state.activeJobId !== jobId) {
    return state;
  }

  const updated: SessionQueueState = {
    activeJobId: null,
    jobs: state.jobs.map((job) =>
      job.jobId === jobId
        ? {
            ...job,
            stage: "failed",
            completedAt: Date.now(),
            error,
          }
        : job,
    ),
  };

  return persistSessionQueue(trimTerminalJobs(updated, maxSavedSummaries));
}

export async function deleteJob(jobId: string): Promise<SessionQueueState> {
  const state = await getSessionQueue();
  const target = state.jobs.find((job) => job.jobId === jobId);
  if (!target) {
    return state;
  }

  const nextState: SessionQueueState = {
    activeJobId: state.activeJobId === jobId ? null : state.activeJobId,
    jobs: state.jobs.filter((job) => job.jobId !== jobId),
  };

  return persistSessionQueue(nextState);
}

export async function clearSessionQueue(): Promise<SessionQueueState> {
  return persistSessionQueue({ jobs: [], activeJobId: null });
}
