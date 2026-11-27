import { describe, expect, it } from "bun:test";
import {
  extractVideoIdFromUrl,
  getThumbnailUrl,
  isValidYouTubeVideoId,
  isYouTubeWatchQueueTabUrl,
} from "../youtube-url";

describe("youtube-url helpers", () => {
  describe("extractVideoIdFromUrl", () => {
    it("parses standard watch URLs (absolute and relative)", () => {
      expect(
        extractVideoIdFromUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"),
      ).toEqual({
        videoId: "dQw4w9WgXcQ",
        isShorts: false,
        canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      });

      expect(extractVideoIdFromUrl("/watch?v=abc123XYZ_-")).toEqual({
        videoId: "abc123XYZ_-",
        isShorts: false,
        canonicalUrl: "https://www.youtube.com/watch?v=abc123XYZ_-",
      });
    });

    it("parses YouTube Shorts URLs", () => {
      expect(
        extractVideoIdFromUrl("https://www.youtube.com/shorts/shortId123?feature=share"),
      ).toEqual({
        videoId: "shortId123",
        isShorts: true,
        canonicalUrl: "https://www.youtube.com/shorts/shortId123",
      });

      expect(extractVideoIdFromUrl("/shorts/onlyPathId")).toEqual({
        videoId: "onlyPathId",
        isShorts: true,
        canonicalUrl: "https://www.youtube.com/shorts/onlyPathId",
      });
    });

    it("parses youtu.be short links", () => {
      expect(extractVideoIdFromUrl("https://youtu.be/shortLink99?si=abc")).toEqual({
        videoId: "shortLink99",
        isShorts: false,
        canonicalUrl: "https://www.youtube.com/watch?v=shortLink99",
      });
    });

    it("returns null for non-video URLs", () => {
      expect(extractVideoIdFromUrl("https://www.youtube.com/")).toBeNull();
      expect(extractVideoIdFromUrl("https://www.youtube.com/@channel")).toBeNull();
      expect(extractVideoIdFromUrl("https://www.youtube.com/shorts/")).toBeNull();
      expect(extractVideoIdFromUrl("https://youtu.be/")).toBeNull();
      expect(extractVideoIdFromUrl("")).toBeNull();
    });
  });

  describe("getThumbnailUrl", () => {
    it("derives the mqdefault YouTube thumbnail URL from videoId", () => {
      expect(getThumbnailUrl("dQw4w9WgXcQ")).toBe(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
      );
    });
  });

  describe("isValidYouTubeVideoId", () => {
    it("accepts standard alphanumeric, dash, and underscore video IDs", () => {
      expect(isValidYouTubeVideoId("dQw4w9WgXcQ")).toBe(true);
      expect(isValidYouTubeVideoId("abc_123-XYZ")).toBe(true);
      expect(isValidYouTubeVideoId("a")).toBe(true);
    });

    it("rejects empty, overly long, or unsafe video IDs", () => {
      expect(isValidYouTubeVideoId("")).toBe(false);
      expect(isValidYouTubeVideoId("a".repeat(65))).toBe(false);
      expect(isValidYouTubeVideoId("abc?v=123")).toBe(false);
      expect(isValidYouTubeVideoId("abc/def")).toBe(false);
      expect(isValidYouTubeVideoId("abc def")).toBe(false);
      expect(isValidYouTubeVideoId("../etc/passwd")).toBe(false);
    });
  });

  describe("isYouTubeWatchQueueTabUrl", () => {
    it("accepts desktop youtube.com pages including homepage, watch, shorts, and search", () => {
      expect(isYouTubeWatchQueueTabUrl("https://www.youtube.com/")).toBe(true);
      expect(isYouTubeWatchQueueTabUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
      expect(isYouTubeWatchQueueTabUrl("https://www.youtube.com/shorts/shortId123")).toBe(true);
      expect(isYouTubeWatchQueueTabUrl("https://www.youtube.com/results?search_query=test")).toBe(
        true,
      );
      expect(isYouTubeWatchQueueTabUrl("https://youtube.com/")).toBe(true);
      expect(isYouTubeWatchQueueTabUrl("http://www.youtube.com/")).toBe(true);
    });

    it("rejects excluded YouTube subdomains, non-YouTube URLs, and invalid inputs", () => {
      expect(isYouTubeWatchQueueTabUrl("https://music.youtube.com/")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("https://studio.youtube.com/")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("https://m.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("https://github.com/")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("https://notyoutube.com/")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("chrome://extensions/")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("chrome-extension://abc/sidepanel.html")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl(undefined)).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("")).toBe(false);
      expect(isYouTubeWatchQueueTabUrl("not-a-url")).toBe(false);
    });
  });
});
