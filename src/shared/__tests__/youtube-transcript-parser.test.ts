import { describe, expect, it } from "bun:test";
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
} from "../youtube-transcript-parser";

describe("youtube-transcript-parser", () => {
  describe("extractVideoDetailsFromHtml", () => {
    it("extracts title and shortDescription from embedded videoDetails JSON", () => {
      const html = `<html><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"abc123","title":"Test \\"Quoted\\" Title","shortDescription":"Line 1\\n00:00 Intro\\n01:30 Main"}};</script></html>`;
      expect(extractVideoDetailsFromHtml(html)).toEqual({
        title: 'Test "Quoted" Title',
        shortDescription: "Line 1\n00:00 Intro\n01:30 Main",
      });
    });

    it("returns null when videoDetails is missing", () => {
      expect(extractVideoDetailsFromHtml("<html><body>No details</body></html>")).toBeNull();
    });
  });

  describe("extractTranscriptParamsFromHtml", () => {
    it("extracts params from getTranscriptEndpoint object", () => {
      const html = `var ytInitialData = {"engagementPanels":[{"getTranscriptEndpoint":{"params":"Cgtsb2dpblZpZDE%3D"}}]};`;
      expect(extractTranscriptParamsFromHtml(html)).toBe("Cgtsb2dpblZpZDE%3D");
    });

    it("returns null when getTranscriptEndpoint is missing", () => {
      expect(extractTranscriptParamsFromHtml("<html></html>")).toBeNull();
    });
  });

  describe("extractClientVersionFromHtml", () => {
    it("extracts INNERTUBE_CLIENT_VERSION when present", () => {
      const html = `ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20260401.01.00"});`;
      expect(extractClientVersionFromHtml(html)).toBe("2.20260401.01.00");
    });

    it("falls back to 2.20250101.00.00 when missing", () => {
      expect(extractClientVersionFromHtml("<html></html>")).toBe("2.20250101.00.00");
    });
  });

  describe("extractApiKeyFromHtml", () => {
    it("extracts INNERTUBE_API_KEY when present", () => {
      const html = `ytcfg.set({"INNERTUBE_API_KEY":"AIzaTestKey123"});`;
      expect(extractApiKeyFromHtml(html)).toBe("AIzaTestKey123");
    });

    it("returns null when missing", () => {
      expect(extractApiKeyFromHtml("<html></html>")).toBeNull();
    });
  });

  describe("extractVisitorDataFromHtml", () => {
    it("extracts VISITOR_DATA when present", () => {
      const html = `ytcfg.set({"VISITOR_DATA":"Cgt2aXNpdG9yMTIz"});`;
      expect(extractVisitorDataFromHtml(html)).toBe("Cgt2aXNpdG9yMTIz");
    });

    it("falls back to visitorData when VISITOR_DATA is absent", () => {
      const html = `var ytInitialData = {"responseContext":{"visitorData":"Cgt2aXNpdG9yNDU2"}};`;
      expect(extractVisitorDataFromHtml(html)).toBe("Cgt2aXNpdG9yNDU2");
    });

    it("returns null when neither is present", () => {
      expect(extractVisitorDataFromHtml("<html></html>")).toBeNull();
    });
  });

  describe("parseChaptersFromDescription", () => {
    it("parses MM:SS and HH:MM:SS chapter timestamps and strips emojis", () => {
      const description = [
        "Intro text without timestamp",
        "00:00 🔥 Opening",
        "03:07 (시트러스) 아틀리에 코롱",
        "1:02:05 Deep Dive",
        "04:00 a",
      ].join("\n");

      expect(parseChaptersFromDescription(description)).toEqual([
        { seconds: 0, timeLabel: "00:00", text: "Opening" },
        { seconds: 187, timeLabel: "03:07", text: "(시트러스) 아틀리에 코롱" },
        { seconds: 3725, timeLabel: "62:05", text: "Deep Dive" },
      ]);
    });

    it("returns empty array for empty description", () => {
      expect(parseChaptersFromDescription("")).toEqual([]);
    });
  });

  describe("parseGetTranscriptResponse", () => {
    it("parses nested initialSegments and merges short segments", () => {
      const response = {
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
                                endMs: "3000",
                                snippet: { runs: [{ text: "Hello " }, { text: "world" }] },
                              },
                            },
                            {
                              transcriptSegmentRenderer: {
                                startMs: "3500",
                                endMs: "6000",
                                snippet: { runs: [{ text: "from YouTube." }] },
                              },
                            },
                            {
                              transcriptSegmentRenderer: {
                                startMs: "20000",
                                snippet: { runs: [{ text: "Second part." }] },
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

      expect(parseGetTranscriptResponse(response)).toEqual([
        { startSeconds: 1, endSeconds: 6, text: "Hello world from YouTube." },
        { startSeconds: 20, endSeconds: 24, text: "Second part." },
      ]);
    });

    it("returns null when no segments exist", () => {
      expect(parseGetTranscriptResponse({ actions: [] })).toBeNull();
      expect(parseGetTranscriptResponse(null)).toBeNull();
    });
  });

  describe("extractSapisidFromCookie", () => {
    it("prefers SAPISID over __Secure-3PAPISID and __Secure-1PAPISID", () => {
      const cookie = "__Secure-1PAPISID=one; __Secure-3PAPISID=three; SAPISID=primary/val=1";
      expect(extractSapisidFromCookie(cookie)).toBe("primary/val=1");
    });

    it("falls back to __Secure-3PAPISID then __Secure-1PAPISID", () => {
      expect(
        extractSapisidFromCookie("__Secure-1PAPISID=one; __Secure-3PAPISID=three"),
      ).toBe("three");
      expect(extractSapisidFromCookie("OTHER=foo; __Secure-1PAPISID=one")).toBe("one");
    });

    it("returns null when no matching cookie is present", () => {
      expect(extractSapisidFromCookie("PREF=tz=UTC; SID=abc")).toBeNull();
      expect(extractSapisidFromCookie("")).toBeNull();
    });
  });

  describe("buildSapisidHashHeader", () => {
    it("computes SAPISIDHASH <ts>_<sha1hex> with lowercase hex", async () => {
      const sapisid = "test-sapisid-value";
      const origin = "https://www.youtube.com";
      const ts = 1700000000;
      const expectedHex = new Bun.CryptoHasher("sha1")
        .update(`${ts} ${sapisid} ${origin}`)
        .digest("hex");

      const header = await buildSapisidHashHeader(sapisid, origin, ts);
      expect(header).toBe(`SAPISIDHASH ${ts}_${expectedHex}`);
    });

    it("uses default origin and current timestamp when omitted", async () => {
      const header = await buildSapisidHashHeader("my-sapisid");
      expect(header).toMatch(/^SAPISIDHASH \d+_[0-9a-f]{40}$/);
    });
  });

  describe("modern get_panel transcript helpers", () => {
    it("encodes PAmodern_transcript_view params matching live YouTube protobuf payload", () => {
      expect(MODERN_TRANSCRIPT_PANEL_ID).toBe("PAmodern_transcript_view");
      expect(buildModernTranscriptPanelParams("UA3qEfR11zM")).toBe("qgkPCgtVQTNxRWZSMTF6TRgC");
    });

    it("parses macroMarkersPanelItemViewModel transcript segments and timeline chapters from get_panel response", () => {
      const panelPayload = {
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
                              title: "Chapter 1: The future of code review",
                            },
                          },
                          onTap: {
                            innertubeCommand: {
                              watchEndpoint: { startTimeSeconds: 0 },
                            },
                          },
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
                                      simpleText: "We review code for one reason.",
                                      timestamp: "0:00",
                                    },
                                  },
                                ],
                              },
                            },
                            onTap: {
                              innertubeCommand: {
                                watchEndpoint: { startTimeSeconds: 0 },
                              },
                            },
                          },
                        },
                        {
                          macroMarkersPanelItemViewModel: {
                            item: {
                              timelineItemViewModel: {
                                timestamp: "0:08",
                                contentItems: [
                                  {
                                    transcriptSegmentViewModel: {
                                      simpleText: "What if we didn't need to review code?",
                                      timestamp: "0:08",
                                    },
                                  },
                                ],
                              },
                            },
                            onTap: {
                              innertubeCommand: {
                                watchEndpoint: { startTimeSeconds: 8 },
                              },
                            },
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
      };

      const parsed = parseGetPanelTranscriptResponse(panelPayload);
      expect(parsed.segments).toEqual([
        { startSeconds: 0, endSeconds: 8, text: "We review code for one reason." },
        { startSeconds: 8, endSeconds: 12, text: "What if we didn't need to review code?" },
      ]);
      expect(parsed.chapters).toEqual([
        { seconds: 0, timeLabel: "00:00", text: "Chapter 1: The future of code review" },
      ]);
    });
  });
});
