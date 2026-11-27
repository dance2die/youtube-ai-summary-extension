import type { VideoMetadata } from "../shared/types";
import { extractVideoIdFromUrl } from "../shared/youtube-url";

export { extractVideoIdFromUrl };

export const VIDEO_CARD_SELECTOR = [
  "ytd-rich-item-renderer",
  "ytd-video-renderer",
  "ytd-compact-video-renderer",
  "ytd-grid-video-renderer",
  "ytd-reel-item-renderer",
  "ytm-shorts-lockup-view-model",
].join(", ");

let cachedVideoMetadata: VideoMetadata | null = null;

export function getCachedVideoMetadata(): VideoMetadata | null {
  return cachedVideoMetadata;
}

export function setCachedVideoTarget(meta: VideoMetadata): void {
  cachedVideoMetadata = meta;
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Finds metadata for a specific video: the hover/right-click cache first,
 * otherwise any card on the page linking to that video ID.
 */
export function findVideoMetadataById(videoId: string): VideoMetadata | null {
  if (!VIDEO_ID_PATTERN.test(videoId)) return null;
  if (cachedVideoMetadata?.videoId === videoId) return cachedVideoMetadata;

  const anchors = document.querySelectorAll(
    `a[href*="v=${videoId}"], a[href*="/shorts/${videoId}"]`,
  );
  for (const anchor of Array.from(anchors)) {
    const href = anchor.getAttribute("href") ?? "";
    if (extractVideoIdFromUrl(href)?.videoId !== videoId) continue;
    const extracted = extractVideoMetadataFromElement(anchor);
    if (extracted?.metadata.videoId === videoId) return extracted.metadata;
  }
  return null;
}

/**
 * Extracts VideoMetadata from a YouTube card element (or any descendant inside it).
 */
export function extractVideoMetadataFromElement(
  target: Element | null,
): { card: HTMLElement; metadata: VideoMetadata } | null {
  if (!target) return null;
  const card = target.closest(VIDEO_CARD_SELECTOR) as HTMLElement | null;
  if (!card) return null;

  const anchor =
    (card.querySelector("a.yt-lockup-metadata-view-model__title") as HTMLAnchorElement | null) ||
    (card.querySelector("a#video-title-link") as HTMLAnchorElement | null) ||
    (card.querySelector("a#video-title") as HTMLAnchorElement | null) ||
    (card.querySelector("h3 a[href*='/watch?v=']") as HTMLAnchorElement | null) ||
    (card.querySelector("a[href*='/watch?v=']:not([aria-hidden='true'])") as HTMLAnchorElement | null) ||
    (card.querySelector("a[href*='/watch?v='], a[href*='/shorts/']") as HTMLAnchorElement | null);

  const href = anchor?.getAttribute("href") || anchor?.href;
  if (!href) return null;

  const parsed = extractVideoIdFromUrl(href);
  if (!parsed) return null;

  const titleEl =
    card.querySelector("a.yt-lockup-metadata-view-model__title") ||
    card.querySelector("#video-title") ||
    card.querySelector(".shortsLockupViewModelHostMetadataTitle span") ||
    card.querySelector("h3 a") ||
    anchor;

  const title =
    titleEl?.getAttribute("title")?.trim() ||
    titleEl?.textContent?.trim() ||
    anchor?.getAttribute("aria-label")?.trim() ||
    "";

  if (!title) return null;

  const channelEl =
    card.querySelector("ytd-channel-name a") ||
    card.querySelector("#channel-name a") ||
    card.querySelector("#channel-name #text") ||
    card.querySelector(".yt-content-metadata-view-model__metadata-text");
  const channelName = channelEl?.textContent?.trim() || "YouTube";

  const durationEl =
    card.querySelector("ytd-thumbnail-overlay-time-status-renderer #text") ||
    card.querySelector("yt-thumbnail-badge-view-model .yt-badge-shape__text") ||
    card.querySelector(".yt-badge-shape__text") ||
    card.querySelector(".badge-shape-wiz__text");
  const durationText = durationEl?.textContent?.trim() || (parsed.isShorts ? "Shorts" : "");

  const metaSpans = Array.from(
    card.querySelectorAll(
      "#metadata-line span, .shortsLockupViewModelHostMetadataSubhead span, .yt-content-metadata-view-model__metadata-text",
    ),
  );
  const viewCountText =
    metaSpans.find((s) => /view|조회수/i.test(s.textContent || ""))?.textContent?.trim() || "";

  return {
    card,
    metadata: {
      videoId: parsed.videoId,
      title,
      channelName,
      durationText,
      viewCountText,
      videoUrl: parsed.canonicalUrl,
      isShorts: parsed.isShorts,
    },
  };
}
