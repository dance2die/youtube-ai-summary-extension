export interface ParsedYouTubeUrl {
  videoId: string;
  isShorts: boolean;
  canonicalUrl: string;
}

/**
 * Extracts YouTube video ID from /watch?v=..., /shorts/..., or youtu.be/... URLs.
 */
export function extractVideoIdFromUrl(rawUrl: string): ParsedYouTubeUrl | null {
  if (!rawUrl) return null;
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
 * Derives the YouTube thumbnail URL from a video ID at render time.
 */
export function getThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Validates a YouTube video ID before passing it to DOM queries or MAIN-world commands.
 */
export function isValidYouTubeVideoId(videoId: string): boolean {
  return typeof videoId === "string" && YOUTUBE_VIDEO_ID_PATTERN.test(videoId);
}

/**
 * Returns true only for desktop YouTube tabs (www.youtube.com / youtube.com)
 * that host `<ytd-app>` and support the native miniplayer Watch Queue.
 */
export function isYouTubeWatchQueueTabUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return url.hostname === "www.youtube.com" || url.hostname === "youtube.com";
  } catch {
    return false;
  }
}
