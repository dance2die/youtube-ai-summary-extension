import { classifyVideo } from "../shared/classifier";
import type {
  AnalysisResult,
  ExtensionSettings,
  FallbackInfo,
  PrefetchedYouTubeVideoData,
  VideoMetadata,
} from "../shared/types";
import { synthesizeWithBuiltInAI } from "./builtin-ai";
import { fetchYouTubeVideoData } from "./caption-fetcher";
import {
  classifyTopicWithGist,
  extractAnswerAndKeyMoments,
} from "./desert-ant";
import { scoreWithJev } from "./jev-scorer";

/**
 * Full hybrid analysis pipeline (REQ-3 & REQ-4):
 * Tier 1 Captions & Chapters -> Desert Ant Gist & Extractive -> Optional Built-in AI -> open-jev Verdict.
 */
export async function analyzeVideoPipeline(
  inputVideo: VideoMetadata,
  settings: ExtensionSettings,
  onProgress?: (stage: "fetching" | "analyzing") => void,
  prefetchedVideoData?: PrefetchedYouTubeVideoData,
): Promise<AnalysisResult> {
  const hadTitle = inputVideo.title.trim().length > 0;
  let video = inputVideo;
  let { intent, outputLang } = classifyVideo(video.title, video.isShorts);

  // 1. Tier 1: Fetch captions & chapters in offscreen worker (or reuse prefetched data)
  onProgress?.("fetching");
  const hasPrefetchedSegments =
    Array.isArray(prefetchedVideoData?.segments) &&
    prefetchedVideoData.segments.length > 0;
  let data = hasPrefetchedSegments
    ? prefetchedVideoData!
    : await fetchYouTubeVideoData(video.videoId, outputLang);

  // Title unknown (e.g. right-click where the page couldn't supply metadata):
  // recover it from the player response so classification and prompts use the real title.
  if (!hadTitle && data.title) {
    video = { ...video, title: data.title };
    const reclassified = classifyVideo(video.title, video.isShorts);
    intent = reclassified.intent;
    if (reclassified.outputLang !== outputLang) {
      outputLang = reclassified.outputLang;
      if (!hasPrefetchedSegments) {
        // Captions were picked for the wrong language; fetch again for the real one.
        data = await fetchYouTubeVideoData(video.videoId, outputLang);
      }
    }
  }

  const segments = data.segments ?? [];
  const chapters = data.chapters ?? [];

  const transcriptSource =
    segments.length > 0 ? "youtube-captions" : "metadata-fallback";

  const fullText = segments.map((s) => s.text).join(" ");
  const reasons: string[] = [];

  if (transcriptSource === "metadata-fallback") {
    reasons.push("No captions available — metadata fallback used");
  }

  // 2. Desert Ant Gist topic tag + Extractive Direct Answer & [MM:SS] Key Moments (or Chapters)
  onProgress?.("analyzing");
  const [topicTag, extracted] = await Promise.all([
    classifyTopicWithGist(video.title, fullText),
    Promise.resolve(
      extractAnswerAndKeyMoments(video.title, segments, intent, outputLang, chapters),
    ),
  ]);

  let directAnswer = extracted.directAnswer;
  let summarySource: FallbackInfo["summarySource"] = "extractive";

  // 3. Optional Built-in Browser AI synthesis (Chrome Gemini Nano / Edge Phi-4-mini)
  if (!settings.useBuiltInAI) {
    reasons.push("Built-in AI disabled in settings");
  } else if (fullText.length > 0) {
    const synthesized = await synthesizeWithBuiltInAI({
      title: video.title,
      transcriptSnippet: fullText,
      intent,
      outputLang,
    });
    if (synthesized.text) {
      directAnswer = synthesized.text;
      summarySource = "builtin-ai";
    } else if (synthesized.reason) {
      reasons.push(synthesized.reason);
    }
  }

  // 4. open-jev single-pass Verdict
  const { verdict, verdictSource, fallbackReason } = await scoreWithJev(
    video.title,
    directAnswer,
    intent,
  );
  if (verdictSource === "fallback") {
    reasons.push(fallbackReason ?? "open-jev fallback verdict used");
  }

  const fallback: FallbackInfo = {
    summarySource,
    verdictSource,
    reasons,
  };

  return {
    video,
    intent,
    outputLang,
    topicTag,
    verdict,
    directAnswer,
    keyMoments: extracted.keyMoments,
    fallback,
    transcriptSource,
  };
}
