import type { AddToYouTubeQueueResponse } from "../shared/types";
import { isValidYouTubeVideoId } from "../shared/youtube-url";

export const YOUTUBE_QUEUE_REQUEST_EVENT = "yt-ai:add-to-youtube-queue:request";
export const YOUTUBE_QUEUE_RESPONSE_EVENT = "yt-ai:add-to-youtube-queue:response";
export const CLOSE_YOUTUBE_DROPDOWN_EVENT = "yt-ai:close-youtube-dropdown";

interface PolymerDropdownElement extends Element {
  close?: () => void;
  cancel?: () => void;
}

export interface YtdAppElement extends HTMLElement {
  resolveCommand?: (command: unknown) => unknown;
  fire?: (eventName: string, detail?: unknown) => unknown;
}

/**
 * Builds YouTube's internal `addToPlaylistCommand` (`PLAYLIST_EDIT_LIST_TYPE_QUEUE`)
 * payload with `onCreateListCommand` so YouTube natively creates a Watch Queue when
 * empty or appends to an existing Watch Queue when active.
 */
export function buildAddToQueueCommand(videoId: string) {
  return {
    signalServiceEndpoint: {
      signal: "CLIENT_SIGNAL",
      actions: [
        {
          addToPlaylistCommand: {
            openMiniplayer: true,
            openListPanel: true,
            videoId,
            listType: "PLAYLIST_EDIT_LIST_TYPE_QUEUE",
            onCreateListCommand: {
              commandMetadata: {
                webCommandMetadata: {
                  sendPost: true,
                  apiUrl: "/youtubei/v1/playlist/create",
                },
              },
              createPlaylistServiceEndpoint: {
                videoIds: [videoId],
                params: "CAQ%3D",
              },
            },
            videoIds: [videoId],
            videoCommand: {
              commandMetadata: {
                webCommandMetadata: {
                  url: `/watch?v=${videoId}`,
                  webPageType: "WEB_PAGE_TYPE_WATCH",
                  rootVe: 3832,
                },
              },
              watchEndpoint: {
                videoId,
              },
            },
          },
        },
      ],
    },
  };
}

/**
 * Dispatches YouTube's native Watch Queue command on `<ytd-app>` using a 3-tier strategy:
 * 1. `app.resolveCommand(command)` (preferred; awaits thenable and fails fast without fallback)
 * 2. `app.fire("yt-action", ...)` (only when `resolveCommand` is absent)
 * 3. `CustomEvent("yt-action", ...)` on an upgraded `<ytd-app>` (only when both are absent)
 */
export async function dispatchAddToQueueOnYtdApp(
  videoId: string,
  doc: Document = document,
): Promise<AddToYouTubeQueueResponse> {
  if (!isValidYouTubeVideoId(videoId)) {
    return { ok: false, error: "Invalid YouTube video ID." };
  }

  const app = doc.querySelector("ytd-app") as YtdAppElement | null;
  if (!app) {
    return { ok: false, error: "YouTube page is not ready. Try again." };
  }

  const command = buildAddToQueueCommand(videoId);

  // Tier 1: Preferred — fail-fast if present (do not fall through to Tier 2)
  if (typeof app.resolveCommand === "function") {
    try {
      const res = app.resolveCommand(command);
      if (res && typeof (res as PromiseLike<unknown>).then === "function") {
        await res;
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "YouTube rejected the queue command." };
    }
  }

  const actionDetail = {
    actionName: "yt-service-request",
    args: [app, command],
    optionalAction: false,
    returnValue: [],
  };

  // Tier 2: Polymer `fire` fallback — only if `resolveCommand` is absent
  if (typeof app.fire === "function") {
    try {
      app.fire("yt-action", actionDetail);
      return { ok: true };
    } catch {
      return { ok: false, error: "YouTube rejected the queue command." };
    }
  }

  // Tier 3: Upgraded-element `CustomEvent` fallback — only if both `resolveCommand` and `fire` are absent
  const registry =
    doc.defaultView?.customElements ??
    (typeof customElements !== "undefined" ? customElements : undefined);
  const isUpgraded =
    Boolean(registry?.get?.("ytd-app")) ||
    (typeof HTMLElement !== "undefined" && app.constructor !== HTMLElement);

  if (!isUpgraded) {
    return { ok: false, error: "YouTube page is not ready. Try again." };
  }

  try {
    app.dispatchEvent(
      new CustomEvent("yt-action", {
        bubbles: true,
        composed: true,
        detail: actionDetail,
      }),
    );
    return { ok: true };
  } catch {
    return { ok: false, error: "YouTube rejected the queue command." };
  }
}

/**
 * Registers the MAIN-world window event listener that bridges isolated-world
 * queue requests to `<ytd-app>`. Returns a cleanup function that unregisters it.
 */
export function registerYouTubeQueueBridge(
  targetWindow: Window = window,
  doc: Document = document,
): () => void {
  const onRequest = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail = event.detail as { requestId?: unknown; videoId?: unknown } | null;
    if (!detail || typeof detail !== "object") return;

    const requestId = detail.requestId;
    if (typeof requestId !== "string" || requestId.length === 0) return;

    const videoId = typeof detail.videoId === "string" ? detail.videoId : "";

    void dispatchAddToQueueOnYtdApp(videoId, doc)
      .then(
        (response): AddToYouTubeQueueResponse => response,
        (): AddToYouTubeQueueResponse => ({
          ok: false,
          error: "Could not add video to YouTube queue.",
        }),
      )
      .then((response) => {
        targetWindow.dispatchEvent(
          new CustomEvent(YOUTUBE_QUEUE_RESPONSE_EVENT, {
            detail: { requestId, ...response },
          }),
        );
      });
  };

  const onCloseDropdown = (event: Event) => {
    const target = event.target;
    let dropdown: Element | null = null;
    if (typeof Element !== "undefined" && target instanceof Element) {
      dropdown = target.matches("tp-yt-iron-dropdown")
        ? target
        : target.closest("tp-yt-iron-dropdown");
    }
    if (!dropdown) {
      dropdown = doc.querySelector("tp-yt-iron-dropdown[opened]");
    }

    const candidate = dropdown as PolymerDropdownElement | null;
    if (!candidate) return;

    try {
      if (typeof candidate.close === "function") {
        candidate.close();
        event.preventDefault();
      } else if (typeof candidate.cancel === "function") {
        candidate.cancel();
        event.preventDefault();
      }
    } catch {
      // Do not call preventDefault() if Polymer's close()/cancel() throws.
    }
  };

  targetWindow.addEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, onRequest);
  doc.addEventListener(CLOSE_YOUTUBE_DROPDOWN_EVENT, onCloseDropdown);
  return () => {
    targetWindow.removeEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, onRequest);
    doc.removeEventListener(CLOSE_YOUTUBE_DROPDOWN_EVENT, onCloseDropdown);
  };
}
