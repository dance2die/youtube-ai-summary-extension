export const YOUTUBE_INNERTUBE_DNR_RULE_ID = 1;

/**
 * Strips `Origin` and `Referer` headers from extension-initiated YouTube Innertube
 * `/youtubei/v1/player` POST requests so YouTube does not reject offscreen requests
 * with 403 Forbidden due to `Origin: chrome-extension://<id>`.
 */
export async function ensureYouTubeInnertubeHeaderRule(): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = (globalThis as any)?.chrome;
  const extensionId = c?.runtime?.id;
  const updateDynamicRules = c?.declarativeNetRequest?.updateDynamicRules;

  if (typeof extensionId !== "string" || !extensionId || typeof updateDynamicRules !== "function") {
    return false;
  }

  try {
    await updateDynamicRules({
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
            initiatorDomains: [extensionId],
            resourceTypes: ["xmlhttprequest", "other"],
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}
