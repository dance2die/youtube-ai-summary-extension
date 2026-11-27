import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { fetchYouTubeVideoData } from "../caption-fetcher";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("fetchYouTubeVideoData caption resilience", () => {
  it("falls back to raw XML caption track when fmt=json3 returns an empty body and sends credentials", async () => {
    const fetchCalls: Array<{ url: string; credentials?: RequestCredentials }> = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push({ url, credentials: init?.credentials });

      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  {
                    baseUrl: "https://www.youtube.com/api/timedtext?v=test123&lang=en",
                    languageCode: "en",
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("fmt=json3")) {
        return new Response("", { status: 200 });
      }

      if (url.includes("/api/timedtext")) {
        return new Response(
          `<transcript><text start="1.5" dur="3.0">First caption line.</text><text start="5.0" dur="2.5">Second caption line.</text></transcript>`,
          { status: 200, headers: { "Content-Type": "text/xml" } },
        );
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("test123", "en");

    expect(result.segments).not.toBeNull();
    expect(result.segments?.length).toBeGreaterThan(0);
    expect(result.segments?.[0]?.text).toContain("First caption line.");

    const timedTextCalls = fetchCalls.filter((c) => c.url.includes("/api/timedtext"));
    expect(timedTextCalls.length).toBe(2);
    expect(timedTextCalls[0]?.credentials).toBe("include");
    expect(timedTextCalls[1]?.credentials).toBe("include");
  });

  it("returns the video title from the player response videoDetails", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({ videoDetails: { title: "  Every mouse company will copy this.  " } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("Hxo4ya19N3o", "en");
    expect(result.title).toBe("Every mouse company will copy this.");
  });
});
