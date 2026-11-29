import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { fetchYouTubeTranscriptFromTab } from "../youtube-transcript";

const originalFetch = globalThis.fetch;
const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");

function setMockDocumentCookie(cookie: string | undefined): void {
  if (cookie === undefined) {
    Reflect.deleteProperty(globalThis, "document");
    return;
  }
  Object.defineProperty(globalThis, "document", {
    value: { cookie },
    configurable: true,
    writable: true,
  });
}

beforeEach(() => {
  globalThis.fetch = originalFetch;
  setMockDocumentCookie(undefined);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalDocumentDescriptor) {
    Object.defineProperty(globalThis, "document", originalDocumentDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "document");
  }
});

describe("fetchYouTubeTranscriptFromTab", () => {
  it("fetches watch page and calls get_transcript with auth, visitorData, and WEB headers", async () => {
    setMockDocumentCookie("PREF=hl=en; SAPISID=mySapisidToken");

    const fetchCalls: Array<{
      url: string;
      method?: string;
      credentials?: RequestCredentials;
      headers?: Record<string, string>;
      body?: string;
    }> = [];

    const watchHtml = `<!doctype html><html><head><script>
      ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20260401.01.00","INNERTUBE_API_KEY":"AIzaKey999","VISITOR_DATA":"Cgt2aXNpdG9yOTk5"});
      var ytInitialPlayerResponse = {"videoDetails":{"title":"  Tab Video Title  ","shortDescription":"00:00 Intro\\n01:15 Main Topic"}};
      var ytInitialData = {"engagementPanels":[{"getTranscriptEndpoint":{"params":"Cgtsb2dpblZpZDE%3D"}}]};
    </script></head><body></body></html>`;

    const transcriptResponse = {
      actions: [
        {
          updateEngagementPanelAction: {
            content: {
              transcriptSegmentListRenderer: {
                initialSegments: [
                  {
                    transcriptSegmentRenderer: {
                      startMs: "1000",
                      endMs: "4000",
                      snippet: { runs: [{ text: "Hello from tab." }] },
                    },
                  },
                ],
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
        headers: init?.headers as Record<string, string> | undefined,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url === "https://www.youtube.com/watch?v=vid123") {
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

    const result = await fetchYouTubeTranscriptFromTab("vid123", "ko");

    expect(result).toEqual({
      title: "Tab Video Title",
      chapters: [
        { seconds: 0, timeLabel: "00:00", text: "Intro" },
        { seconds: 75, timeLabel: "01:15", text: "Main Topic" },
      ],
      segments: [{ startSeconds: 1, endSeconds: 4, text: "Hello from tab." }],
    });

    const watchCall = fetchCalls[0];
    expect(watchCall?.url).toBe("https://www.youtube.com/watch?v=vid123");
    expect(watchCall?.credentials).toBe("include");

    const transcriptCall = fetchCalls.find((c) => c.url.includes("/youtubei/v1/get_transcript"));
    expect(transcriptCall?.url).toBe(
      "https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false&key=AIzaKey999",
    );
    expect(transcriptCall?.method).toBe("POST");
    expect(transcriptCall?.credentials).toBe("include");
    expect(transcriptCall?.headers?.["Content-Type"]).toBe("application/json");
    expect(transcriptCall?.headers?.["X-Origin"]).toBe("https://www.youtube.com");
    expect(transcriptCall?.headers?.["X-YouTube-Client-Name"]).toBe("1");
    expect(transcriptCall?.headers?.["X-YouTube-Client-Version"]).toBe("2.20260401.01.00");
    expect(transcriptCall?.headers?.["X-Goog-Visitor-Id"]).toBe("Cgt2aXNpdG9yOTk5");
    expect(transcriptCall?.headers?.["Authorization"]).toMatch(/^SAPISIDHASH \d+_[0-9a-f]{40}$/);

    expect(JSON.parse(transcriptCall?.body ?? "{}")).toEqual({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20260401.01.00",
          hl: "ko",
          visitorData: "Cgt2aXNpdG9yOTk5",
        },
      },
      params: "Cgtsb2dpblZpZDE%3D",
    });
  });

  it("omits optional key, visitorData, and Authorization when unavailable", async () => {
    const fetchCalls: Array<{
      url: string;
      headers?: Record<string, string>;
      body?: string;
    }> = [];

    const watchHtml = `<html><script>
      var ytInitialData = {"getTranscriptEndpoint":{"params":"paramsOnly"}};
    </script></html>`;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push({
        url,
        headers: init?.headers as Record<string, string> | undefined,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.startsWith("https://www.youtube.com/watch")) {
        return new Response(watchHtml, { status: 200 });
      }

      if (url.includes("/youtubei/v1/get_transcript")) {
        return new Response(
          JSON.stringify({
            actions: [
              {
                transcriptSegmentListRenderer: {
                  initialSegments: [
                    {
                      transcriptSegmentRenderer: {
                        startMs: "0",
                        endMs: "2000",
                        snippet: { runs: [{ text: "No auth line." }] },
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeTranscriptFromTab("vidNoAuth", "en");

    expect(result.segments).toEqual([{ startSeconds: 0, endSeconds: 2, text: "No auth line." }]);
    const transcriptCall = fetchCalls.find((c) => c.url.includes("/youtubei/v1/get_transcript"));
    expect(transcriptCall?.url).toBe(
      "https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false",
    );
    expect(transcriptCall?.headers?.["X-YouTube-Client-Version"]).toBe("2.20250101.00.00");
    expect(transcriptCall?.headers?.["X-Goog-Visitor-Id"]).toBeUndefined();
    expect(transcriptCall?.headers?.["Authorization"]).toBeUndefined();
    expect(JSON.parse(transcriptCall?.body ?? "{}")).toEqual({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20250101.00.00",
          hl: "en",
        },
      },
      params: "paramsOnly",
    });
  });

  it("skips get_transcript and returns chapters/title when params are absent", async () => {
    const fetchCalls: string[] = [];
    const watchHtml = `<html><script>
      var ytInitialPlayerResponse = {"videoDetails":{"title":"No Transcript Video","shortDescription":"00:00 Start"}};
    </script></html>`;

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push(url);
      return new Response(watchHtml, { status: 200 });
    }) as typeof fetch;

    const result = await fetchYouTubeTranscriptFromTab("noParams", "en");

    expect(fetchCalls).toEqual([
      "https://www.youtube.com/watch?v=noParams",
      "https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false",
    ]);
    expect(result).toEqual({
      segments: null,
      title: "No Transcript Video",
      chapters: [{ seconds: 0, timeLabel: "00:00", text: "Start" }],
    });
  });

  it("never throws when get_transcript or watch fetch fails", async () => {
    globalThis.fetch = (async () => {
      throw new Error("Network failure");
    }) as unknown as typeof fetch;

    const result = await fetchYouTubeTranscriptFromTab("boom", "en");
    expect(result).toEqual({
      segments: null,
      chapters: [],
      title: undefined,
    });
  });

  it("fetches transcript segments and chapters via modern youtubei/v1/get_panel first", async () => {
    setMockDocumentCookie("SAPISID=panel-sapisid");
    let panelBody: Record<string, unknown> | undefined;
    let getTranscriptCalls = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/watch?v=UA3qEfR11zM")) {
        return new Response(
          `<html><script>"videoDetails":{"title":"The End of Code Review","shortDescription":""},"INNERTUBE_CLIENT_VERSION":"2.20261125.00.00","VISITOR_DATA":"vis-modern"</script></html>`,
          { status: 200 },
        );
      }

      if (url.includes("/youtubei/v1/get_panel")) {
        panelBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            content: {
              engagementPanelSectionListRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        itemSectionRenderer: {
                          header: {
                            macroMarkersPanelItemViewModel: {
                              item: {
                                timelineChapterViewModel: {
                                  title: "Chapter 1: Intro",
                                },
                              },
                              onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds: 0 } } },
                            },
                          },
                          contents: [
                            {
                              macroMarkersPanelItemViewModel: {
                                item: {
                                  timelineItemViewModel: {
                                    timestamp: "0:00",
                                    contentItems: [
                                      {
                                        transcriptSegmentViewModel: {
                                          simpleText: "Formal verification proves intent.",
                                          timestamp: "0:00",
                                        },
                                      },
                                    ],
                                  },
                                },
                                onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds: 0 } } },
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/youtubei/v1/get_transcript")) {
        getTranscriptCalls++;
      }

      return new Response("", { status: 404 });
    }) as typeof fetch;

    const result = await fetchYouTubeTranscriptFromTab("UA3qEfR11zM", "en");

    expect(getTranscriptCalls).toBe(0);
    expect(panelBody?.panelId).toBe("PAmodern_transcript_view");
    expect(panelBody?.params).toBe("qgkPCgtVQTNxRWZSMTF6TRgC");
    expect(result.title).toBe("The End of Code Review");
    expect(result.segments).toEqual([
      { startSeconds: 0, endSeconds: 4, text: "Formal verification proves intent." },
    ]);
    expect(result.chapters).toEqual([
      { seconds: 0, timeLabel: "00:00", text: "Chapter 1: Intro" },
    ]);
  });
});
