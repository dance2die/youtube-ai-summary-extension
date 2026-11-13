import type { OutputLang, TranscriptSegment } from "../shared/types";

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Array<{ utf8?: string }>;
}

/**
 * Fetches YouTube's built-in timedtext captions (json3) without navigating the active tab (REQ-3.1).
 */
export async function fetchYouTubeCaptions(
  videoId: string,
  preferredLang: OutputLang,
): Promise<TranscriptSegment[] | null> {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const html = await fetch(watchUrl, { credentials: "include" }).then((r) => r.text());

    const tracks = extractCaptionTracksFromHtml(html);
    if (!tracks || tracks.length === 0) return null;

    const chosen = selectBestCaptionTrack(tracks, preferredLang);
    if (!chosen) return null;

    const json3Url = chosen.baseUrl.includes("fmt=")
      ? chosen.baseUrl
      : `${chosen.baseUrl}&fmt=json3`;

    const data = (await fetch(json3Url).then((r) => r.json())) as {
      events?: Json3Event[];
    };

    if (!data.events || data.events.length === 0) return null;

    const segments: TranscriptSegment[] = [];
    for (const ev of data.events) {
      if (typeof ev.tStartMs !== "number" || !ev.segs) continue;
      const text = ev.segs
        .map((s) => s.utf8 || "")
        .join("")
        .replace(/\s+/g, " ")
        .trim();

      if (!text || text === "\n") continue;

      const startSeconds = Math.floor(ev.tStartMs / 1000);
      const endSeconds =
        typeof ev.dDurationMs === "number"
          ? Math.floor((ev.tStartMs + ev.dDurationMs) / 1000)
          : startSeconds + 4;

      segments.push({ startSeconds, endSeconds, text });
    }

    return mergeShortSegments(segments);
  } catch (err) {
    console.warn("[YT-AI] Tier 1 caption fetch failed:", err);
    return null;
  }
}

function extractCaptionTracksFromHtml(html: string): CaptionTrack[] | null {
  const marker = '"captionTracks":';
  const idx = html.indexOf(marker);
  if (idx === -1) return null;

  const start = html.indexOf("[", idx);
  if (start === -1) return null;

  let depth = 0;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    if (html[i] === "[") depth++;
    else if (html[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end === -1) return null;

  try {
    const raw = html.slice(start, end);
    return JSON.parse(raw) as CaptionTrack[];
  } catch {
    return null;
  }
}

function selectBestCaptionTrack(
  tracks: CaptionTrack[],
  preferredLang: OutputLang,
): CaptionTrack | null {
  const targetPrefix = preferredLang === "ko" ? "ko" : "en";
  const manualExact = tracks.find(
    (t) => t.languageCode.startsWith(targetPrefix) && t.kind !== "asr",
  );
  if (manualExact) return manualExact;

  const autoExact = tracks.find((t) => t.languageCode.startsWith(targetPrefix));
  if (autoExact) return autoExact;

  const enFallback = tracks.find((t) => t.languageCode.startsWith("en"));
  return enFallback || tracks[0] || null;
}

/**
 * Merges tiny 1-2 word caption events into readable sentence-sized chunks (~6-10s).
 */
function mergeShortSegments(raw: TranscriptSegment[]): TranscriptSegment[] {
  const merged: TranscriptSegment[] = [];
  let current: TranscriptSegment | null = null;

  for (const seg of raw) {
    if (!current) {
      current = { ...seg };
      continue;
    }

    const combinedLen = current.text.length + seg.text.length;
    const endsSentence = /[.?!다요죠]$/.test(current.text);

    if (!endsSentence && combinedLen < 120 && seg.startSeconds - current.startSeconds < 12) {
      current.text = `${current.text} ${seg.text}`.trim();
      current.endSeconds = seg.endSeconds;
    } else {
      merged.push(current);
      current = { ...seg };
    }
  }

  if (current) merged.push(current);
  return merged;
}
