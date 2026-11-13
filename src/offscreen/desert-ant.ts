import type {
  IntentType,
  OutputLang,
  TimestampBullet,
  TranscriptSegment,
} from "../shared/types";

let gistInstance: { classify: (text: string, opts?: { topK?: number }) => Promise<Array<{ name: string; score: number }>> } | null = null;
let vozInstance: { transcribe: (audio: Float32Array | ArrayBuffer | Blob) => Promise<{ text: string; words?: Array<{ text: string; start: number; end: number }> }> } | null = null;

/**
 * Tier 2 Audio Fallback using Desert Ant Voz + browser-safe word-boundary alignment (REQ-3.2).
 */
export async function transcribeWithVozAndAlign(
  audioInput: Float32Array | ArrayBuffer | Blob,
): Promise<TranscriptSegment[]> {
  try {
    if (!vozInstance) {
      const { Voz } = await import("@desert-ant-labs/voz");
      vozInstance = await Voz.load();
    }
    const result = await vozInstance.transcribe(audioInput);

    if (result.words && result.words.length > 0) {
      return groupAlignedWordsIntoSegments(result.words);
    }

    if (result.text.trim()) {
      return [{ startSeconds: 0, endSeconds: 15, text: result.text.trim() }];
    }
  } catch (err) {
    console.warn("[YT-AI] Voz Tier 2 transcription unavailable:", err);
  }
  return [];
}

function groupAlignedWordsIntoSegments(
  words: Array<{ text: string; start: number; end: number }>,
): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  let bucket: Array<{ text: string; start: number; end: number }> = [];

  for (const w of words) {
    bucket.push(w);
    const joined = bucket.map((b) => b.text).join(" ");
    if (/[.?!]$/.test(w.text) || joined.length >= 90) {
      const firstWord = bucket[0];
      if (firstWord) {
        segments.push({
          startSeconds: Math.floor(firstWord.start),
          endSeconds: Math.ceil(w.end),
          text: joined.trim(),
        });
      }
      bucket = [];
    }
  }

  const firstRemaining = bucket[0];
  const lastRemaining = bucket[bucket.length - 1];
  if (firstRemaining && lastRemaining) {
    segments.push({
      startSeconds: Math.floor(firstRemaining.start),
      endSeconds: Math.ceil(lastRemaining.end),
      text: bucket.map((b) => b.text).join(" ").trim(),
    });
  }

  return segments;
}

/**
 * Classifies topic via Desert Ant Gist (@desert-ant-labs/gist + @litertjs/core) (REQ-4.1).
 */
export async function classifyTopicWithGist(
  title: string,
  transcriptText: string,
): Promise<string> {
  try {
    if (!gistInstance) {
      const { Gist } = await import("@desert-ant-labs/gist");
      gistInstance = await Gist.load();
    }
    const snippet = `${title}\n${transcriptText.slice(0, 600)}`;
    const topics = await gistInstance.classify(snippet, { topK: 1 });
    const topTopic = topics?.[0];
    if (topTopic?.name) {
      return topTopic.name;
    }
  } catch (err) {
    console.warn("[YT-AI] Gist classification fallback:", err);
  }
  return inferFallbackTopic(title);
}

function inferFallbackTopic(title: string): string {
  if (/치매|건강|다이어트|질병|콜라|health|doctor|study/i.test(title)) return "Health";
  if (/선거|대통령|상원|공화당|트럼프|election|politics|fox/i.test(title)) return "Politics";
  if (/perfume|vanille|향수|패션|style/i.test(title)) return "Style";
  if (/ceo|nvidia|ai|tech|게임|doom|trailer/i.test(title)) return "Tech & Media";
  return "General";
}

export function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Deterministic extractive selector (REQ-4.2):
 * Picks the decisive conclusion quote for the Direct Answer box and top 3 [MM:SS] moments.
 */
export function extractAnswerAndKeyMoments(
  title: string,
  segments: TranscriptSegment[],
  intent: IntentType,
  lang: OutputLang,
): { directAnswer: string; keyMoments: TimestampBullet[] } {
  if (segments.length === 0) {
    return {
      directAnswer:
        lang === "ko"
          ? "이 영상은 자막이 제공되지 않아 제목 기반 요약만 표시합니다."
          : "No captions were available for this video; open to view audio.",
      keyMoments: [],
    };
  }

  const titleTokens = tokenize(title);

  // Score each segment by keyword overlap + conclusion/reveal cues + position weight
  const scored = segments.map((seg, idx) => {
    const segTokens = tokenize(seg.text);
    const overlap = Array.from(segTokens).filter((t) => titleTokens.has(t)).length;
    const positionRatio = idx / Math.max(1, segments.length - 1);

    let cueBoost = 0;
    if (/결론|반전|핵심|원인|때문에|아니라|실제로|reveal|because|actually|reason|verdict|means/i.test(seg.text)) {
      cueBoost += 3;
    }
    // Answers and reveals typically appear in the middle-to-end of the video
    if (intent === "answer" && positionRatio > 0.35) {
      cueBoost += 1.5;
    }
    if (intent === "why" && positionRatio > 0.25 && positionRatio < 0.85) {
      cueBoost += 1.5;
    }

    const lengthScore = Math.min(seg.text.length, 140) / 70;
    const totalScore = overlap * 1.8 + cueBoost + lengthScore;

    return { seg, idx, totalScore };
  });

  // Top decisive segment for Direct Answer
  const best = [...scored].sort((a, b) => b.totalScore - a.totalScore)[0];
  const directAnswer = best
    ? `"${best.seg.text}" [${formatTimestamp(best.seg.startSeconds)}]`
    : "";

  // Pick up to 3 well-spaced key moments sorted chronologically
  const picks: typeof scored = [];
  const sortedByScore = [...scored].sort((a, b) => b.totalScore - a.totalScore);
  for (const candidate of sortedByScore) {
    if (picks.length >= 3) break;
    const tooClose = picks.some(
      (p) => Math.abs(p.seg.startSeconds - candidate.seg.startSeconds) < 12,
    );
    if (!tooClose) {
      picks.push(candidate);
    }
  }

  const keyMoments: TimestampBullet[] = picks
    .sort((a, b) => a.seg.startSeconds - b.seg.startSeconds)
    .map((p) => ({
      seconds: p.seg.startSeconds,
      timeLabel: formatTimestamp(p.seg.startSeconds),
      text: p.seg.text,
    }));

  return { directAnswer, keyMoments };
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2),
  );
}
