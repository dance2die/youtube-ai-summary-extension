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

  it("falls back to watch page + youtubei/v1/get_transcript when player returns LOGIN_REQUIRED", async () => {
    const fetchCalls: Array<{
      url: string;
      method?: string;
      credentials?: RequestCredentials;
      headers?: HeadersInit;
      body?: string;
    }> = [];

    const watchHtml = `<!doctype html><html><head><script>
      ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20260401.01.00","INNERTUBE_API_KEY":"AIzaTestKey123"});
      var ytInitialData = {"engagementPanels":[{"engagementPanelSectionListRenderer":{"content":{"continuationItemRenderer":{"continuationEndpoint":{"getTranscriptEndpoint":{"params":"Cgtsb2dpblZpZDE%3D"}}}}}}]};
    </script></head><body></body></html>`;

    const transcriptResponse = {
      actions: [
        {
          updateEngagementPanelAction: {
            content: {
              transcriptRenderer: {
                content: {
                  transcriptSearchPanelRenderer: {
                    body: {
                      transcriptSegmentListRenderer: {
                        initialSegments: [
                          {
                            transcriptSegmentRenderer: {
                              startMs: "1200",
                              endMs: "4800",
                              snippet: {
                                runs: [{ text: "Hello " }, { text: "from get_transcript." }],
                              },
                            },
                          },
                          {
                            transcriptSegmentRenderer: {
                              startMs: "15000",
                              endMs: "19500",
                              snippet: {
                                runs: [{ text: "Second segment here." }],
                              },
                            },
                          },
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    };

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push({
        url,
        method: init?.method,
        credentials: init?.credentials,
        headers: init?.headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({ playabilityStatus: { status: "LOGIN_REQUIRED" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://www.youtube.com/watch?v=loginVid1") {
        return new Response(watchHtml, { status: 200, headers: { "Content-Type": "text/html" } });
      }

      if (url.includes("/youtubei/v1/get_transcript")) {
        return new Response(JSON.stringify(transcriptResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("loginVid1", "en");

    expect(result.segments).toEqual([
      { startSeconds: 1, endSeconds: 4, text: "Hello from get_transcript." },
      { startSeconds: 15, endSeconds: 19, text: "Second segment here." },
    ]);

    const watchCall = fetchCalls.find((c) => c.url === "https://www.youtube.com/watch?v=loginVid1");
    expect(watchCall?.credentials).toBe("include");

    const transcriptCall = fetchCalls.find((c) => c.url.includes("/youtubei/v1/get_transcript"));
    expect(transcriptCall).toBeDefined();
    expect(transcriptCall?.url).toBe(
      "https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false&key=AIzaTestKey123",
    );
    expect(transcriptCall?.method).toBe("POST");
    expect(transcriptCall?.credentials).toBe("include");
    expect(JSON.parse(transcriptCall?.body ?? "{}")).toEqual({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20260401.01.00",
          hl: "en",
        },
      },
      params: "Cgtsb2dpblZpZDE%3D",
    });
  });

  it("recovers video title and description chapters from watch HTML when player returns LOGIN_REQUIRED", async () => {
    const watchHtml = `<!doctype html><html><head><script>
      var ytInitialPlayerResponse = {"videoDetails":{"videoId":"loginVid2","title":"Recovered Watch Title","shortDescription":"Summary\\n00:00 Opening\\n02:15 Deep Dive\\n05:30 Wrap Up"}};
      var ytInitialData = {"getTranscriptEndpoint":{"params":"paramsVid2"}};
    </script></head><body></body></html>`;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({ playabilityStatus: { status: "LOGIN_REQUIRED" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://www.youtube.com/watch?v=loginVid2") {
        return new Response(watchHtml, { status: 200, headers: { "Content-Type": "text/html" } });
      }

      if (url.includes("/youtubei/v1/get_transcript")) {
        return new Response(
          JSON.stringify({
            actions: [
              {
                updateEngagementPanelAction: {
                  content: {
                    transcriptSegmentListRenderer: {
                      initialSegments: [
                        {
                          transcriptSegmentRenderer: {
                            startMs: "0",
                            endMs: "3000",
                            snippet: { runs: [{ text: "Opening line." }] },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("loginVid2", "ko");

    expect(result.title).toBe("Recovered Watch Title");
    expect(result.chapters).toEqual([
      { seconds: 0, timeLabel: "00:00", text: "Opening" },
      { seconds: 135, timeLabel: "02:15", text: "Deep Dive" },
      { seconds: 330, timeLabel: "05:30", text: "Wrap Up" },
    ]);
    expect(result.segments).toEqual([{ startSeconds: 0, endSeconds: 3, text: "Opening line." }]);
  });

  it("falls back to watch HTML captionTracks when get_transcript fails or returns empty", async () => {
    const fetchCalls: string[] = [];
    const watchHtml = `<!doctype html><html><head><script>
      ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20260401.01.00"});
      var ytInitialData = {"getTranscriptEndpoint":{"params":"failingParams"}};
      var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?v=fallback1&lang=en","languageCode":"en"}]}}};
    </script></head><body></body></html>`;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push(url);

      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({ playabilityStatus: { status: "LOGIN_REQUIRED" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://www.youtube.com/watch?v=fallback1") {
        return new Response(watchHtml, { status: 200, headers: { "Content-Type": "text/html" } });
      }

      if (url.includes("/youtubei/v1/get_transcript")) {
        return new Response(JSON.stringify({ actions: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/api/timedtext") && url.includes("fmt=json3")) {
        return new Response(
          JSON.stringify({
            events: [{ tStartMs: 2000, dDurationMs: 3000, segs: [{ utf8: "Fallback caption track." }] }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("fallback1", "en");

    expect(fetchCalls.some((u) => u === "https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false")).toBe(
      true,
    );
    expect(result.segments).toEqual([{ startSeconds: 2, endSeconds: 5, text: "Fallback caption track." }]);
  });

  it("falls back to watch HTML captionTracks when getTranscriptEndpoint.params is absent", async () => {
    const fetchCalls: string[] = [];
    const watchHtml = `<!doctype html><html><head><script>
      var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?v=fallback2&lang=en","languageCode":"en"}]}}};
    </script></head><body></body></html>`;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push(url);

      if (url.includes("/youtubei/v1/player")) {
        return new Response(
          JSON.stringify({ playabilityStatus: { status: "LOGIN_REQUIRED" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://www.youtube.com/watch?v=fallback2") {
        return new Response(watchHtml, { status: 200, headers: { "Content-Type": "text/html" } });
      }

      if (url.includes("/api/timedtext") && url.includes("fmt=json3")) {
        return new Response(
          JSON.stringify({
            events: [{ tStartMs: 4000, dDurationMs: 2000, segs: [{ utf8: "Direct track fallback." }] }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeVideoData("fallback2", "en");

    expect(result.segments).toEqual([{ startSeconds: 4, endSeconds: 6, text: "Direct track fallback." }]);
    expect(fetchCalls.some((u) => u.includes("/youtubei/v1/get_transcript"))).toBe(false);
  });
});
