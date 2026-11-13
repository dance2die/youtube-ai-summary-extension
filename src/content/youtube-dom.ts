import type { VideoMetadata } from "../shared/types";

export const VIDEO_CARD_SELECTOR = [
  "ytd-rich-item-renderer",
  "ytd-video-renderer",
  "ytd-compact-video-renderer",
  "ytd-grid-video-renderer",
  "ytd-reel-item-renderer",
  "ytm-shorts-lockup-view-model",
].join(", ");

let cachedCardElement: HTMLElement | null = null;
let cachedVideoMetadata: VideoMetadata | null = null;

export function getCachedVideoCard(): HTMLElement | null {
  return cachedCardElement;
}

export function getCachedVideoMetadata(): VideoMetadata | null {
  return cachedVideoMetadata;
}

export function setCachedVideoTarget(card: HTMLElement, meta: VideoMetadata): void {
  cachedCardElement = card;
  cachedVideoMetadata = meta;
}

/**
 * Extracts YouTube video ID from /watch?v=..., /shorts/..., or youtu.be/... URLs.
 */
export function extractVideoIdFromUrl(rawUrl: string): {
  videoId: string;
  isShorts: boolean;
  canonicalUrl: string;
} | null {
  try {
    const url = new URL(rawUrl, "https://www.youtube.com");
    if (url.pathname.startsWith("/shorts/")) {
      const id = url.pathname.split("/shorts/")[1]?.split(/[/?#]/)[0];
      if (!id) return null;
      return {
        videoId: id,
        isShorts: true,
        canonicalUrl: `https://www.youtube.com/shorts/${id}`,
      };
    }

    const vParam = url.searchParams.get("v");
    if (vParam) {
      return {
        videoId: vParam,
        isShorts: false,
        canonicalUrl: `https://www.youtube.com/watch?v=${vParam}`,
      };
    }

    if (url.hostname === "youtu.be") {
      const id = url.pathname.replace(/^\//, "").split(/[/?#]/)[0];
      if (!id) return null;
      return {
        videoId: id,
        isShorts: false,
        canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
      };
    }
  } catch {
    return null;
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

/**
 * Triggers YouTube's native "Add to queue" action on the cached video card (REQ-5.2).
 */
export async function triggerAddToQueueOnCard(card: HTMLElement | null): Promise<boolean> {
  if (!card) return false;

  // 1. Try direct hover-overlay "Add to queue" button if present on the thumbnail
  const directQueueBtn = card.querySelector(
    'button[aria-label*="Add to queue" i], button[aria-label*="현재 재생목록에 추가" i], ytd-thumbnail-overlay-toggle-button-renderer[aria-label*="queue" i]',
  ) as HTMLElement | null;

  if (directQueueBtn) {
    directQueueBtn.click();
    return true;
  }

  // 2. Fallback: open the card's 3-dot (⋮) menu and click "Add to queue"
  const menuBtn = card.querySelector(
    '#menu button, button[aria-label*="Action menu" i], button[aria-label*="작업 메뉴" i]',
  ) as HTMLElement | null;

  if (!menuBtn) return false;

  menuBtn.click();

  await new Promise((resolve) => setTimeout(resolve, 120));
  const popupItems = Array.from(
    document.querySelectorAll("ytd-menu-popup-renderer tp-yt-paper-item, ytd-menu-service-item-renderer"),
  );
  const queueItem = popupItems.find((item) =>
    /add to queue|현재 재생목록에 추가/i.test(item.textContent || ""),
  ) as HTMLElement | undefined;

  if (queueItem) {
    queueItem.click();
    return true;
  }

  return false;
}
