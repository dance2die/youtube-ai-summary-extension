import { classifyVideo } from "../shared/classifier";
import type {
  AnalysisResult,
  ExtensionSettings,
  TranscriptSegment,
  VideoMetadata,
} from "../shared/types";
import { synthesizeWithBuiltInAI } from "./builtin-ai";
import { fetchYouTubeCaptions } from "./caption-fetcher";
import {
  classifyTopicWithGist,
  extractAnswerAndKeyMoments,
} from "./desert-ant";
import { scoreWithJev } from "./jev-scorer";

/**
 * Full hybrid analysis pipeline (REQ-3 & REQ-4):
 * Tier 1 Captions -> Desert Ant Gist & Extractive -> Optional Built-in AI -> open-jev Verdict/Bait Score.
 */
export async function analyzeVideoPipeline(
  video: VideoMetadata,
  settings: ExtensionSettings,
  prefetchedSegments?: TranscriptSegment[],
): Promise<AnalysisResult> {
  const { intent, outputLang } = classifyVideo(video.title, video.isShorts);

  // 1. Tier 1: Use same-origin prefetched captions if available, else fetch in offscreen
  const segments =
    prefetchedSegments && prefetchedSegments.length > 0
      ? prefetchedSegments
      : await fetchYouTubeCaptions(video.videoId, outputLang);
  const transcriptSource =
    segments && segments.length > 0 ? "youtube-captions" : "metadata-fallback";

  const fullText = (segments || []).map((s) => s.text).join(" ");

  // 2. Desert Ant Gist topic tag + Extractive Direct Answer & [MM:SS] Key Moments
  const [topicTag, extracted] = await Promise.all([
    classifyTopicWithGist(video.title, fullText),
    Promise.resolve(
      extractAnswerAndKeyMoments(video.title, segments || [], intent, outputLang),
    ),
  ]);

  let directAnswer = extracted.directAnswer;
  let usedBuiltInAI = false;

  // 3. Optional Built-in Browser AI synthesis (Chrome Gemini Nano / Edge Phi-4-mini)
  if (settings.useBuiltInAI && fullText.length > 0) {
    const synthesized = await synthesizeWithBuiltInAI({
      title: video.title,
      transcriptSnippet: fullText,
      intent,
      outputLang,
    });
    if (synthesized) {
      directAnswer = synthesized;
      usedBuiltInAI = true;
    }
  }

  // 4. open-jev single-pass Verdict & Bait Score
  const { verdict, baitScore } = await scoreWithJev(
    video.title,
    directAnswer,
    intent,
  );

  return {
    video,
    intent,
    outputLang,
    topicTag,
    verdict,
    baitScore,
    directAnswer,
    keyMoments: extracted.keyMoments,
    usedBuiltInAI,
    transcriptSource,
  };
}
