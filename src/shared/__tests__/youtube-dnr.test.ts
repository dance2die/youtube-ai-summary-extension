import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  YOUTUBE_INNERTUBE_DNR_RULE_ID,
  ensureYouTubeInnertubeHeaderRule,
} from "../youtube-dnr";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = globalThis as any;
let savedChrome: unknown;

beforeEach(() => {
  savedChrome = g.chrome;
  delete g.chrome;
});

afterEach(() => {
  if (savedChrome === undefined) delete g.chrome;
  else g.chrome = savedChrome;
});

describe("ensureYouTubeInnertubeHeaderRule", () => {
  it("registers a dynamic DNR rule stripping origin and referer for extension-initiated YouTube player requests", async () => {
    const calls: Array<Record<string, unknown>> = [];
    g.chrome = {
      runtime: { id: "test-extension-id" },
      declarativeNetRequest: {
        updateDynamicRules: async (opts: Record<string, unknown>) => {
          calls.push(opts);
        },
      },
    };

    const applied = await ensureYouTubeInnertubeHeaderRule();

    expect(applied).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      removeRuleIds: [YOUTUBE_INNERTUBE_DNR_RULE_ID],
      addRules: [
        {
          id: YOUTUBE_INNERTUBE_DNR_RULE_ID,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [
              { header: "origin", operation: "remove" },
              { header: "referer", operation: "remove" },
            ],
          },
          condition: {
            urlFilter: "||youtube.com/youtubei/v1/player",
            initiatorDomains: ["test-extension-id"],
            resourceTypes: ["xmlhttprequest", "other"],
          },
        },
      ],
    });
  });

  it("returns false safely when declarativeNetRequest is unavailable", async () => {
    g.chrome = { runtime: { id: "test-extension-id" } };
    const applied = await ensureYouTubeInnertubeHeaderRule();
    expect(applied).toBe(false);
  });
});
