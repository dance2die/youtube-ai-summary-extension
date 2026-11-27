export type IntentType = "answer" | "why" | "summary";

export type OutputLang = "ko" | "en";

export type VerdictType =
  | "CONFIRMED"
  | "EXAGGERATED"
  | "MYTH / CLICKBAIT"
  | "SPOILER";

export interface VideoMetadata {
  videoId: string;
  title: string;
  channelName: string;
  durationText: string;
  viewCountText: string;
  videoUrl: string;
  isShorts: boolean;
}

export interface TimestampBullet {
  seconds: number;
  timeLabel: string;
  text: string;
}

export interface TranscriptSegment {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export type JobStage = "queued" | "fetching" | "analyzing" | "ready" | "failed";

export interface FallbackInfo {
  summarySource: "builtin-ai" | "extractive";
  verdictSource: "open-jev" | "fallback";
  reasons: string[];
}

export interface AnalysisResult {
  video: VideoMetadata;
  intent: IntentType;
  outputLang: OutputLang;
  topicTag: string;
  verdict: VerdictType;
  /** @deprecated Removed when legacy console-ui and jev-scorer bait scoring are removed in Milestones 2B/3B. */
  baitScore: number; // 0.0 - 5.0
  directAnswer: string;
  keyMoments: TimestampBullet[];
  /** @deprecated Replaced by `fallback` in Milestones 2B/3B. */
  usedBuiltInAI: boolean;
  /** Per-video fallback provenance; becomes required once offscreen pipeline migrates in Milestone 2B. */
  fallback?: FallbackInfo;
  transcriptSource: "youtube-captions" | "voz-audio" | "metadata-fallback";
}

export interface QueueJob {
  jobId: string;
  video: VideoMetadata;
  stage: JobStage;
  enqueuedAt: number;
  completedAt?: number;
  result?: AnalysisResult;
  error?: string;
}

export interface SessionQueueState {
  jobs: QueueJob[];
  activeJobId: string | null;
}

export type EnqueueStatus = "queued" | "duplicate-queued" | "duplicate-ready";

export interface ExtensionSettings {
  useBuiltInAI: boolean;
  maxSavedSummaries: number;
}

export type ExtensionMessage =
  | { type: "UPDATE_CONTEXT_MENU"; video: VideoMetadata }
  | { type: "ENQUEUE_VIDEO"; video: VideoMetadata }
  | { type: "QUEUE_TOAST"; status: EnqueueStatus; title: string }
  | { type: "DELETE_JOB"; jobId: string }
  | { type: "CLEAR_SESSION_QUEUE" }
  | { type: "RESET_SESSION_QUEUE" }
  | {
      /** @deprecated Replaced by ENQUEUE_VIDEO in Milestone 3A/3B. */
      type: "ANALYZE_VIDEO";
      video: VideoMetadata;
      prefetchedSegments?: TranscriptSegment[];
      prefetchedChapters?: TimestampBullet[];
    }
  | {
      type: "RUN_OFFSCREEN_ANALYSIS";
      jobId?: string;
      video: VideoMetadata;
      settings: ExtensionSettings;
      /** @deprecated Removed in Milestone 2B/3B. */
      prefetchedSegments?: TranscriptSegment[];
      /** @deprecated Removed in Milestone 2B/3B. */
      prefetchedChapters?: TimestampBullet[];
    }
  | { type: "ANALYSIS_RESULT"; jobId?: string; result: AnalysisResult }
  | {
      type: "ANALYSIS_ERROR";
      jobId?: string;
      /** @deprecated Removed in Milestone 3B. */
      video: VideoMetadata;
      error: string;
    }
  | {
      type: "ANALYSIS_PROGRESS";
      jobId?: string;
      /** @deprecated Removed in Milestone 3B. */
      videoId?: string;
      stage: "fetching" | "analyzing" | (string & {});
    };
