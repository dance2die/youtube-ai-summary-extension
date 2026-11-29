import type { TimestampBullet, TranscriptSegment } from "./types";

const DEFAULT_WEB_CLIENT_VERSION = "2.20250101.00.00";
const SAPISID_COOKIE_NAMES = ["SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID"] as const;
export const MODERN_TRANSCRIPT_PANEL_ID = "PAmodern_transcript_view";

export function buildModernTranscriptPanelParams(videoId: string): string {
  const videoBytes = new TextEncoder().encode(videoId);
  const payload = new Uint8Array(videoBytes.length + 7);
  payload[0] = 0xaa;
  payload[1] = 0x09;
  payload[2] = videoBytes.length + 4;
  payload[3] = 0x0a;
  payload[4] = videoBytes.length;
  payload.set(videoBytes, 5);
  payload[5 + videoBytes.length] = 0x18;
  payload[6 + videoBytes.length] = 0x02;

  let binary = "";
  for (const byte of payload) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

interface TranscriptSegmentRenderer {
  startMs?: string | number;
  endMs?: string | number;
  snippet?: {
    runs?: Array<{ text?: string }>;
  };
}

function extractJsonObjectAfterMarker(text: string, marker: string): unknown | null {
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const idx = text.indexOf(marker, searchFrom);
    if (idx === -1) return null;

    const afterMarker = idx + marker.length;
    const start = text.indexOf("{", afterMarker);
    if (start === -1) return null;

    if (text.slice(afterMarker, start).trim() !== "") {
      searchFrom = afterMarker;
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }

    if (end !== -1) {
      try {
        return JSON.parse(text.slice(start, end));
      } catch {
        // Try next occurrence if this one is not valid JSON
      }
    }

    searchFrom = afterMarker;
  }

  return null;
}

export function extractVideoDetailsFromHtml(
  html: string,
): { title?: string; shortDescription?: string } | null {
  const parsed = extractJsonObjectAfterMarker(html, '"videoDetails":');
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  return {
    title: typeof record.title === "string" ? record.title : undefined,
    shortDescription: typeof record.shortDescription === "string" ? record.shortDescription : undefined,
  };
}

export function extractTranscriptParamsFromHtml(html: string): string | null {
  const parsed = extractJsonObjectAfterMarker(html, '"getTranscriptEndpoint":');
  if (parsed && typeof parsed === "object") {
    const params = (parsed as Record<string, unknown>).params;
    if (typeof params === "string" && params.length > 0) {
      return params;
    }
  }
  const match = /"getTranscriptEndpoint"\s*:\s*\{\s*"params"\s*:\s*"([^"]+)"/.exec(html);
  return match?.[1] ?? null;
}

export function extractClientVersionFromHtml(html: string): string {
  const match = /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/.exec(html);
  return match?.[1] || DEFAULT_WEB_CLIENT_VERSION;
}

export function extractApiKeyFromHtml(html: string): string | null {
  const match = /"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/.exec(html);
  return match?.[1] ?? null;
}

export function extractVisitorDataFromHtml(html: string): string | null {
  const match =
    /"VISITOR_DATA"\s*:\s*"([^"]+)"/.exec(html) ??
    /"visitorData"\s*:\s*"([^"]+)"/.exec(html);
  return match?.[1] ?? null;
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

function collectTranscriptRenderers(node: unknown, out: TranscriptSegmentRenderer[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectTranscriptRenderers(item, out);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (Array.isArray(record.initialSegments)) {
    for (const seg of record.initialSegments) {
      if (seg && typeof seg === "object" && "transcriptSegmentRenderer" in seg) {
        const renderer = (seg as { transcriptSegmentRenderer?: unknown }).transcriptSegmentRenderer;
        if (renderer && typeof renderer === "object") {
          out.push(renderer as TranscriptSegmentRenderer);
        }
      }
    }
    return;
  }

  for (const value of Object.values(record)) {
    collectTranscriptRenderers(value, out);
  }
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

export function parseGetTranscriptResponse(data: unknown): TranscriptSegment[] | null {
  const renderers: TranscriptSegmentRenderer[] = [];
  collectTranscriptRenderers(data, renderers);
  if (renderers.length === 0) return null;

  const segments: TranscriptSegment[] = [];
  for (const renderer of renderers) {
    const startMs = Number(renderer.startMs);
    if (!Number.isFinite(startMs)) continue;

    const runs = renderer.snippet?.runs;
    const text = Array.isArray(runs)
      ? runs
          .map((r) => r.text ?? "")
          .join("")
          .replace(/\s+/g, " ")
          .trim()
      : "";
    if (!text) continue;

    const startSeconds = Math.floor(startMs / 1000);
    const endMs = renderer.endMs !== undefined ? Number(renderer.endMs) : NaN;
    const endSeconds = Number.isFinite(endMs) ? Math.floor(endMs / 1000) : startSeconds + 4;

    segments.push({ startSeconds, endSeconds, text });
  }

  return segments.length > 0 ? mergeShortSegments(segments) : null;
}

function parseTimestampLabelToSeconds(label: unknown): number | null {
  if (typeof label !== "string") return null;
  const trimmed = label.trim();
  if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) return null;
  const parts = trimmed.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
  if (parts.length === 3) return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
  return null;
}

function formatSecondsLabel(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function extractStartSecondsFromMacroMarker(marker: Record<string, unknown>, fallbackTimestamp?: unknown): number | null {
  const onTap = marker.onTap as Record<string, unknown> | undefined;
  const cmd = onTap?.innertubeCommand as Record<string, unknown> | undefined;
  const watchEndpoint = cmd?.watchEndpoint as Record<string, unknown> | undefined;
  if (typeof watchEndpoint?.startTimeSeconds === "number" && Number.isFinite(watchEndpoint.startTimeSeconds)) {
    return Math.max(0, Math.floor(watchEndpoint.startTimeSeconds));
  }
  return parseTimestampLabelToSeconds(fallbackTimestamp);
}

function collectModernPanelItems(
  node: unknown,
  rawSegments: Array<{ startSeconds: number; text: string }>,
  chapters: TimestampBullet[],
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectModernPanelItems(item, rawSegments, chapters);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.macroMarkersPanelItemViewModel && typeof record.macroMarkersPanelItemViewModel === "object") {
    const marker = record.macroMarkersPanelItemViewModel as Record<string, unknown>;
    const item = marker.item as Record<string, unknown> | undefined;

    const chapterVm = item?.timelineChapterViewModel as Record<string, unknown> | undefined;
    if (chapterVm && typeof chapterVm.title === "string" && chapterVm.title.trim()) {
      const seconds = extractStartSecondsFromMacroMarker(marker) ?? 0;
      chapters.push({
        seconds,
        timeLabel: formatSecondsLabel(seconds),
        text: chapterVm.title.trim(),
      });
    }

    const timelineVm = item?.timelineItemViewModel as Record<string, unknown> | undefined;
    const contentItems = timelineVm?.contentItems;
    if (Array.isArray(contentItems)) {
      for (const contentItem of contentItems) {
        if (!contentItem || typeof contentItem !== "object") continue;
        const segVm = (contentItem as Record<string, unknown>).transcriptSegmentViewModel as
          | Record<string, unknown>
          | undefined;
        if (!segVm) continue;

        const text =
          typeof segVm.simpleText === "string"
            ? segVm.simpleText.replace(/\s+/g, " ").trim()
            : "";
        if (!text) continue;

        const startSeconds = extractStartSecondsFromMacroMarker(
          marker,
          segVm.timestamp ?? timelineVm?.timestamp,
        );
        if (startSeconds === null) continue;

        rawSegments.push({ startSeconds, text });
      }
    }
    return;
  }

  for (const value of Object.values(record)) {
    collectModernPanelItems(value, rawSegments, chapters);
  }
}

export function parseGetPanelTranscriptResponse(data: unknown): {
  segments: TranscriptSegment[] | null;
  chapters: TimestampBullet[];
} {
  const rawSegments: Array<{ startSeconds: number; text: string }> = [];
  const chapters: TimestampBullet[] = [];
  collectModernPanelItems(data, rawSegments, chapters);

  if (rawSegments.length === 0) {
    return {
      segments: parseGetTranscriptResponse(data),
      chapters,
    };
  }

  const timedSegments: TranscriptSegment[] = rawSegments.map((seg, idx) => {
    const next = rawSegments[idx + 1];
    const endSeconds =
      next && next.startSeconds > seg.startSeconds
        ? next.startSeconds
        : seg.startSeconds + 4;
    return {
      startSeconds: seg.startSeconds,
      endSeconds,
      text: seg.text,
    };
  });

  return {
    segments: mergeShortSegments(timedSegments),
    chapters,
  };
}

export function extractSapisidFromCookie(cookieString: string): string | null {
  if (!cookieString) return null;

  const cookies = new Map<string, string>();
  for (const pair of cookieString.split(";")) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const name = pair.slice(0, eqIndex).trim();
    const value = pair.slice(eqIndex + 1).trim();
    if (name && value && !cookies.has(name)) {
      cookies.set(name, value);
    }
  }

  for (const cookieName of SAPISID_COOKIE_NAMES) {
    const value = cookies.get(cookieName);
    if (value) return value;
  }

  return null;
}

export async function buildSapisidHashHeader(
  sapisid: string,
  origin = "https://www.youtube.com",
  timestampSec?: number,
): Promise<string> {
  const ts = timestampSec ?? Math.floor(Date.now() / 1000);
  const input = new TextEncoder().encode(`${ts} ${sapisid} ${origin}`);
  const digest = await crypto.subtle.digest("SHA-1", input);
  const sha1Hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `SAPISIDHASH ${ts}_${sha1Hex}`;
}
