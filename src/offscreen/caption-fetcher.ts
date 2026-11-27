import type { OutputLang, TimestampBullet, TranscriptSegment } from "../shared/types";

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

export interface YouTubeVideoData {
  segments: TranscriptSegment[] | null;
  chapters: TimestampBullet[];
  /** Video title from the player response, when available. */
  title?: string;
}

/**
 * Parses chapter timestamps (e.g. "03:07 (시트러스) 아틀리에 코롱...") from a video description.
 */
export function parseChaptersFromDescription(description: string): TimestampBullet[] {
  if (!description) return [];
  const chapters: TimestampBullet[] = [];
  const lineRegex = /^\s*(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/gm;
  let match: RegExpExecArray | null;

  while ((match = lineRegex.exec(description)) !== null) {
    const timeStr = match[1] ?? "";
    const rawLabel = (match[2] ?? "")
      .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!rawLabel || rawLabel.length < 2) continue;

    const parts = timeStr.split(":").map(Number);
    let seconds = 0;
    if (parts.length === 2) {
      seconds = (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
    } else if (parts.length === 3) {
      seconds = (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
    }

    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const timeLabel = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    chapters.push({ seconds, timeLabel, text: rawLabel });
  }

  return chapters;
}

/**
 * Fetches both YouTube captions and description chapters without navigating the active tab (REQ-3.1).
 */
export async function fetchYouTubeVideoData(
  videoId: string,
  preferredLang: OutputLang,
): Promise<YouTubeVideoData> {
  let chapters: TimestampBullet[] = [];
  let segments: TranscriptSegment[] | null = null;
  let title: string | undefined;

  // Strategy 1: Innertube Android client /youtubei/v1/player (returns clean shortDescription + captionTracks)
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "ANDROID",
            clientVersion: "20.10.38",
            hl: preferredLang === "ko" ? "ko" : "en",
          },
        },
        videoId,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        videoDetails?: { shortDescription?: string; title?: string };
        captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
      };
      title = json.videoDetails?.title?.trim() || undefined;
      if (json.videoDetails?.shortDescription) {
        chapters = parseChaptersFromDescription(json.videoDetails.shortDescription);
      }
      const tracks = json.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (tracks && tracks.length > 0) {
        segments = await downloadAndParseTrack(tracks, preferredLang);
      }
    }
  } catch (err) {
    console.warn("[YT-AI] Innertube video data fetch failed:", err);
  }

  // Strategy 2: Watch page HTML fallback (when called from youtube.com content script)
  if (!segments) {
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      const html = await fetch(watchUrl, { credentials: "include" }).then((r) => r.text());
      const tracks = extractCaptionTracksFromText(html);
      if (tracks && tracks.length > 0) {
        segments = await downloadAndParseTrack(tracks, preferredLang);
      }
    } catch (err) {
      console.warn("[YT-AI] Watch HTML caption fetch failed:", err);
    }
  }

  return { segments, chapters, title };
}

export async function fetchYouTubeCaptions(
  videoId: string,
  preferredLang: OutputLang,
): Promise<TranscriptSegment[] | null> {
  const { segments } = await fetchYouTubeVideoData(videoId, preferredLang);
  return segments;
}

async function downloadAndParseTrack(
  tracks: CaptionTrack[],
  preferredLang: OutputLang,
): Promise<TranscriptSegment[] | null> {
  const chosen = selectBestCaptionTrack(tracks, preferredLang);
  if (!chosen) return null;

  const u = new URL(chosen.baseUrl);
  u.searchParams.set("fmt", "json3");
  const json3Url = u.toString();

  const candidateUrls = json3Url === chosen.baseUrl ? [json3Url] : [json3Url, chosen.baseUrl];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) continue;

      const textBody = await res.text();
      if (!textBody) continue;

      const parsed = parseCaptionBody(textBody);
      if (parsed && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Try next candidate URL
    }
  }

  return null;
}

function decodeBasicXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function parseCaptionBody(textBody: string): TranscriptSegment[] | null {
  // Handle JSON3 format
  if (textBody.trimStart().startsWith("{")) {
    const data = JSON.parse(textBody) as { events?: Json3Event[] };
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
    return segments.length > 0 ? mergeShortSegments(segments) : null;
  }

  // Fallback srv3 XML parser (<p t="ms" d="ms">...</p>)
  if (textBody.includes("<p ")) {
    const segments: TranscriptSegment[] = [];
    const pRegex = /<p\s+[^>]*t="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
    let match: RegExpExecArray | null;
    while ((match = pRegex.exec(textBody)) !== null) {
      const startMs = Number(match[1]);
      const rawText = decodeBasicXmlEntities(
        (match[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      );
      if (rawText) {
        const startSeconds = Math.floor(startMs / 1000);
        segments.push({ startSeconds, endSeconds: startSeconds + 4, text: rawText });
      }
    }
    if (segments.length > 0) return mergeShortSegments(segments);
  }

  // Fallback standard timedtext XML parser (<text start="s" dur="s">...</text>)
  if (textBody.includes("<text ")) {
    const segments: TranscriptSegment[] = [];
    const textRegex = /<text\s+[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
    let match: RegExpExecArray | null;
    while ((match = textRegex.exec(textBody)) !== null) {
      const startSec = Number(match[1]);
      const durSec = match[2] ? Number(match[2]) : 4;
      const rawText = decodeBasicXmlEntities(
        (match[3] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      );
      if (rawText && Number.isFinite(startSec)) {
        const startSeconds = Math.floor(startSec);
        const endSeconds = Math.max(startSeconds + 1, Math.floor(startSec + (Number.isFinite(durSec) ? durSec : 4)));
        segments.push({ startSeconds, endSeconds, text: rawText });
      }
    }
    if (segments.length > 0) return mergeShortSegments(segments);
  }

  return null;
}

function extractCaptionTracksFromText(html: string): CaptionTrack[] | null {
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
    return JSON.parse(html.slice(start, end)) as CaptionTrack[];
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
