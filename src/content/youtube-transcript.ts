import type { OutputLang, TimestampBullet, TranscriptSegment } from "../shared/types";
import {
  MODERN_TRANSCRIPT_PANEL_ID,
  buildModernTranscriptPanelParams,
  buildSapisidHashHeader,
  extractApiKeyFromHtml,
  extractClientVersionFromHtml,
  extractSapisidFromCookie,
  extractTranscriptParamsFromHtml,
  extractVideoDetailsFromHtml,
  extractVisitorDataFromHtml,
  parseChaptersFromDescription,
  parseGetPanelTranscriptResponse,
  parseGetTranscriptResponse,
} from "../shared/youtube-transcript-parser";

export interface TabTranscriptResult {
  segments: TranscriptSegment[] | null;
  chapters: TimestampBullet[];
  title?: string;
}

export async function fetchYouTubeTranscriptFromTab(
  videoId: string,
  preferredLang: OutputLang,
): Promise<TabTranscriptResult> {
  let chapters: TimestampBullet[] = [];
  let title: string | undefined;

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const watchRes = await fetch(watchUrl, { credentials: "include" });
    if (!watchRes.ok) {
      return { segments: null, chapters, title };
    }

    const html = await watchRes.text();

    const details = extractVideoDetailsFromHtml(html);
    if (details?.title?.trim()) {
      title = details.title.trim();
    }
    if (details?.shortDescription) {
      chapters = parseChaptersFromDescription(details.shortDescription);
    }

    const clientVersion = extractClientVersionFromHtml(html);
    const apiKey = extractApiKeyFromHtml(html);
    const visitorData = extractVisitorDataFromHtml(html);

    const cookieString = typeof document !== "undefined" ? document.cookie : "";
    const sapisid = extractSapisidFromCookie(cookieString);
    const authHeader = sapisid ? await buildSapisidHashHeader(sapisid) : null;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Origin": "https://www.youtube.com",
      "X-YouTube-Client-Name": "1",
      "X-YouTube-Client-Version": clientVersion,
    };

    if (visitorData) {
      headers["X-Goog-Visitor-Id"] = visitorData;
    }
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }

    const clientContext = {
      clientName: "WEB",
      clientVersion,
      hl: preferredLang === "ko" ? "ko" : "en",
      ...(visitorData ? { visitorData } : {}),
    };

    // Primary: YouTube's modern transcript panel endpoint (/youtubei/v1/get_panel)
    try {
      const panelRes = await fetch("https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          context: { client: clientContext },
          panelId: MODERN_TRANSCRIPT_PANEL_ID,
          params: buildModernTranscriptPanelParams(videoId),
        }),
      });
      if (panelRes.ok) {
        const panelJson: unknown = await panelRes.json();
        const parsed = parseGetPanelTranscriptResponse(panelJson);
        if (chapters.length === 0 && parsed.chapters.length > 0) {
          chapters = parsed.chapters;
        }
        if (parsed.segments && parsed.segments.length > 0) {
          return { segments: parsed.segments, chapters, title };
        }
      }
    } catch {
      // Fall through to legacy get_transcript
    }

    // Fallback: legacy /youtubei/v1/get_transcript when params are present in HTML
    const params = extractTranscriptParamsFromHtml(html);
    if (!params) {
      return { segments: null, chapters, title };
    }

    const endpoint = apiKey
      ? `https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false&key=${encodeURIComponent(apiKey)}`
      : "https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false";

    const res = await fetch(endpoint, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({
        context: { client: clientContext },
        params,
      }),
    });

    if (!res.ok) {
      return { segments: null, chapters, title };
    }

    const json: unknown = await res.json();
    const segments = parseGetTranscriptResponse(json);
    return { segments, chapters, title };
  } catch (err) {
    console.warn("[YT-AI] Tab transcript fetch failed:", err);
    return { segments: null, chapters, title };
  }
}
