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
  chapters: TimestampBullet[] = [],
): { directAnswer: string; keyMoments: TimestampBullet[] } {
  // 1. If the video has explicit YouTube chapters (e.g., 6 recommended fragrances), surface them!
  if (chapters.length >= 2) {
    const chapterMoments = chapters.slice(0, 10);
    const listSummary = chapterMoments
      .filter((c) => c.seconds > 0 || chapterMoments.length <= 6)
      .slice(0, 8)
      .map((c) => `[${c.timeLabel}] ${truncateSentence(c.text, 48)}`)
      .join(" | ");

    return {
      directAnswer: listSummary,
      keyMoments: chapterMoments,
    };
  }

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
  const isHowTo = /방법|가이드|직구|하는\s*법|how\s+to|guide|tutorial|step|tips/i.test(title);
  const listCountMatch = title.match(/(\d+)\s*(?:가지|개|best|top|ways|tips|things|reasons|fragrances|games)/i) ||
    title.match(/\btop\s+(\d+)\b/i);
  const targetMoments = listCountMatch
    ? Math.max(3, Math.min(10, Number(listCountMatch[1])))
    : 3;

  // Score each segment by keyword overlap, actionable/conclusion cues, and intro/outro penalty
  const scored = segments.map((seg, idx) => {
    const cleanText = cleanFragment(seg.text);
    const segTokens = tokenize(cleanText);
    const overlap = Array.from(segTokens).filter((t) => titleTokens.has(t)).length;
    const positionRatio = idx / Math.max(1, segments.length - 1);

    let cueBoost = 0;
    if (/결론|반전|핵심|원인|때문에|아니라|실제로|reveal|because|actually|reason|verdict|means/i.test(cleanText)) {
      cueBoost += 3;
    }
    if (isHowTo && /배대지|사서함|관세|통관|결제|사이트|입력|회원가입|배송|주문|할인|first|then|website|step|shipping|order|check/i.test(cleanText)) {
      cueBoost += 3.5;
    }

    // Penalize generic intro/outro chatter
    if (/안녕하세요|오늘|구독|좋아요|여기까지|안녕히|welcome|subscribe|hi guys|thanks for watching/i.test(cleanText)) {
      cueBoost -= 4;
    }
    // Penalize very early intro or very late outro when looking for core content
    if (positionRatio < 0.15 || positionRatio > 0.93) {
      cueBoost -= 1.5;
    } else if (intent === "answer" && positionRatio > 0.35) {
      cueBoost += 1.5;
    } else if (isHowTo && positionRatio >= 0.2 && positionRatio <= 0.88) {
      cueBoost += 1.5;
    }

    const lengthScore = Math.min(cleanText.length, 160) / 80;
    const totalScore = overlap * 1.4 + cueBoost + lengthScore;

    return {
      seg: { ...seg, text: cleanText },
      idx,
      totalScore,
    };
  });

  // Pick up to targetMoments well-spaced key moments (preferring body segments over intro/outro)
  const picks: typeof scored = [];
  const sortedByScore = [...scored].sort((a, b) => b.totalScore - a.totalScore);
  const minGap = segments.length > 10 ? 25 : 10;

  for (const candidate of sortedByScore) {
    if (picks.length >= targetMoments) break;
    if (candidate.seg.text.length < 18) continue;
    const tooClose = picks.some(
      (p) => Math.abs(p.seg.startSeconds - candidate.seg.startSeconds) < minGap,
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

  // For how-to / summary videos, combine the top 2 chronological body takeaways into a cohesive Direct Answer
  let directAnswer = "";
  if (intent === "summary" && keyMoments.length >= 2) {
    directAnswer = keyMoments
      .slice(0, 2)
      .map((m) => `[${m.timeLabel}] ${truncateSentence(m.text, 95)}`)
      .join(" → ");
  } else {
    const best = sortedByScore[0];
    directAnswer = best
      ? `"${truncateSentence(best.seg.text, 160)}" [${formatTimestamp(best.seg.startSeconds)}]`
      : "";
  }

  return { directAnswer, keyMoments };
}

function cleanFragment(text: string): string {
  // Trim leading orphan fragments like "것입니다. " or "이에요. " when a chunk starts mid-sentence
  const trimmed = text.replace(/^(?:것입니다|입니다|이에요|해요|하죠|죠)\.\s+/, "").trim();
  return trimmed || text.trim();
}

function truncateSentence(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen);
  const lastPeriod = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("다. "), cut.lastIndexOf("요. "));
  if (lastPeriod > maxLen * 0.5) {
    return cut.slice(0, lastPeriod + 1).trim();
  }
  return `${cut.trim()}...`;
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
