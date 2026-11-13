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
 * Tries watch-page HTML extraction first, then falls back to Innertube /youtubei/v1/player.
 */
export async function fetchYouTubeCaptions(
  videoId: string,
  preferredLang: OutputLang,
): Promise<TranscriptSegment[] | null> {
  // Strategy 1: Watch page HTML (works reliably when called from youtube.com content script)
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const html = await fetch(watchUrl, { credentials: "include" }).then((r) => r.text());
    const tracks = extractCaptionTracksFromText(html);
    if (tracks && tracks.length > 0) {
      const segments = await downloadAndParseTrack(tracks, preferredLang);
      if (segments && segments.length > 0) return segments;
    }
  } catch (err) {
    console.warn("[YT-AI] Watch HTML caption fetch failed:", err);
  }

  // Strategy 2: Innertube Android client /youtubei/v1/player (returns unencrypted captionTracks)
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
        captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
      };
      const tracks = json.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (tracks && tracks.length > 0) {
        const segments = await downloadAndParseTrack(tracks, preferredLang);
        if (segments && segments.length > 0) return segments;
      }
    }
  } catch (err) {
    console.warn("[YT-AI] Innertube caption fetch failed:", err);
  }

  return null;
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

  const res = await fetch(json3Url);
  if (!res.ok) return null;

  const textBody = await res.text();
  if (!textBody) return null;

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
    return mergeShortSegments(segments);
  }

  // Fallback XML parser (<p t="ms" d="ms">...</p>)
  if (textBody.includes("<p ")) {
    const segments: TranscriptSegment[] = [];
    const pRegex = /<p\s+[^>]*t="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
    let match: RegExpExecArray | null;
    while ((match = pRegex.exec(textBody)) !== null) {
      const startMs = Number(match[1]);
      const rawText = (match[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (rawText) {
        const startSeconds = Math.floor(startMs / 1000);
        segments.push({ startSeconds, endSeconds: startSeconds + 4, text: rawText });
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
