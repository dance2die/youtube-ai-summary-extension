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
