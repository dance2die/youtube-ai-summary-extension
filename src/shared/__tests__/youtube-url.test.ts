import { describe, expect, it } from "bun:test";
import { extractVideoIdFromUrl, getThumbnailUrl } from "../youtube-url";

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
});
