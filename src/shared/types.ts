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

export interface AnalysisResult {
  video: VideoMetadata;
  intent: IntentType;
  outputLang: OutputLang;
  topicTag: string;
  verdict: VerdictType;
  baitScore: number; // 0.0 - 5.0
  directAnswer: string;
  keyMoments: TimestampBullet[];
  usedBuiltInAI: boolean;
  transcriptSource: "youtube-captions" | "voz-audio" | "metadata-fallback";
}

export interface ExtensionSettings {
  useBuiltInAI: boolean;
}

export type ExtensionMessage =
  | { type: "UPDATE_CONTEXT_MENU"; video: VideoMetadata }
  | {
      type: "ANALYZE_VIDEO";
      video: VideoMetadata;
      prefetchedSegments?: TranscriptSegment[];
      prefetchedChapters?: TimestampBullet[];
    }
  | {
      type: "RUN_OFFSCREEN_ANALYSIS";
      video: VideoMetadata;
      settings: ExtensionSettings;
      prefetchedSegments?: TranscriptSegment[];
      prefetchedChapters?: TimestampBullet[];
    }
  | { type: "ANALYSIS_RESULT"; result: AnalysisResult }
  | { type: "ANALYSIS_ERROR"; video: VideoMetadata; error: string }
  | { type: "ANALYSIS_PROGRESS"; videoId: string; stage: string };
