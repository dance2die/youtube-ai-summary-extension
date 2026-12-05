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

export interface PrefetchedYouTubeVideoData {
  segments: TranscriptSegment[] | null;
  chapters: TimestampBullet[];
  title?: string;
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
  directAnswer: string;
  keyMoments: TimestampBullet[];
  fallback: FallbackInfo;
  transcriptSource: "youtube-captions" | "metadata-fallback";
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

export interface AddToYouTubeQueueResponse {
  ok: boolean;
  error?: string;
}

export interface ExtensionSettings {
  useBuiltInAI: boolean;
  maxSavedSummaries: number;
  allowMultiExpand: boolean;
  autoExpandNextOnDelete: boolean;
}

export type ExtensionMessage =
  | { type: "UPDATE_CONTEXT_MENU"; video: VideoMetadata }
  | { type: "ENQUEUE_VIDEO"; video: VideoMetadata }
  | { type: "QUEUE_TOAST"; status: EnqueueStatus; title: string }
  | { type: "GET_VIDEO_METADATA"; videoId: string }
  | { type: "FETCH_YOUTUBE_TRANSCRIPT"; videoId: string; preferredLang: OutputLang }
  | { type: "ADD_TO_YOUTUBE_QUEUE"; videoId: string }
  | { type: "DELETE_JOB"; jobId: string }
  | { type: "CLEAR_SESSION_QUEUE" }
  | { type: "RESET_SESSION_QUEUE" }
  | {
      type: "RUN_OFFSCREEN_ANALYSIS";
      jobId: string;
      video: VideoMetadata;
      settings: ExtensionSettings;
      prefetchedVideoData?: PrefetchedYouTubeVideoData;
    }
  | { type: "ANALYSIS_PROGRESS"; jobId: string; stage: "fetching" | "analyzing" }
  | { type: "ANALYSIS_RESULT"; jobId: string; result: AnalysisResult }
  | { type: "ANALYSIS_ERROR"; jobId: string; error: string };
