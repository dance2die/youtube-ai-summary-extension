import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  CLOSE_YOUTUBE_DROPDOWN_EVENT,
  YOUTUBE_QUEUE_REQUEST_EVENT,
  YOUTUBE_QUEUE_RESPONSE_EVENT,
  buildAddToQueueCommand,
  dispatchAddToQueueOnYtdApp,
  registerYouTubeQueueBridge,
  type YtdAppElement,
} from "../youtube-queue-bridge";
import { requestAddToYouTubeQueue } from "../youtube-queue-client";

describe("YouTube Watch Queue Bridge (MAIN world)", () => {
  let cleanupBridge: (() => void) | null = null;

  afterEach(() => {
    cleanupBridge?.();
    cleanupBridge = null;
    document.body.innerHTML = "";
  });

  describe("buildAddToQueueCommand", () => {
    it("builds the native addToPlaylistCommand payload with onCreateListCommand", () => {
      const videoId = "dQw4w9WgXcQ";
      const cmd = buildAddToQueueCommand(videoId);

      expect(cmd).toEqual({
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
      });
    });
  });

  describe("dispatchAddToQueueOnYtdApp", () => {
    it("rejects invalid video IDs before touching the DOM", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const resolveCommand = mock(() => {});
      app.resolveCommand = resolveCommand;
      document.body.appendChild(app);

      expect(await dispatchAddToQueueOnYtdApp("", document)).toEqual({
        ok: false,
        error: "Invalid YouTube video ID.",
      });
      expect(await dispatchAddToQueueOnYtdApp("../bad id!", document)).toEqual({
        ok: false,
        error: "Invalid YouTube video ID.",
      });
      expect(resolveCommand).not.toHaveBeenCalled();
    });

    it("returns not-ready error when <ytd-app> is missing", async () => {
      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(res).toEqual({
        ok: false,
        error: "YouTube page is not ready. Try again.",
      });
    });

    it("Tier 1: invokes app.resolveCommand synchronously and does not call app.fire", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const resolveCommand = mock(() => {});
      const fire = mock(() => {});
      app.resolveCommand = resolveCommand;
      app.fire = fire;
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("abcDEF123_-", document);
      expect(res).toEqual({ ok: true });
      expect(resolveCommand).toHaveBeenCalledTimes(1);
      expect(resolveCommand).toHaveBeenCalledWith(buildAddToQueueCommand("abcDEF123_-"));
      expect(fire).not.toHaveBeenCalled();
    });

    it("Tier 1: awaits thenable returned by app.resolveCommand", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      let resolved = false;
      app.resolveCommand = mock(async () => {
        await new Promise((r) => setTimeout(r, 15));
        resolved = true;
      });
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(resolved).toBe(true);
      expect(res).toEqual({ ok: true });
    });

    it("Tier 1: fails fast on synchronous throw without falling through to Tier 2", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      app.resolveCommand = mock(() => {
        throw new Error("boom");
      });
      const fire = mock(() => {});
      app.fire = fire;
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(res).toEqual({
        ok: false,
        error: "YouTube rejected the queue command.",
      });
      expect(fire).not.toHaveBeenCalled();
    });

    it("Tier 1: fails fast on async rejection without falling through to Tier 2", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      app.resolveCommand = mock(() => Promise.reject(new Error("async boom")));
      const fire = mock(() => {});
      app.fire = fire;
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(res).toEqual({
        ok: false,
        error: "YouTube rejected the queue command.",
      });
      expect(fire).not.toHaveBeenCalled();
    });

    it("Tier 2: falls back to app.fire when resolveCommand is absent", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const fire = mock(() => {});
      app.fire = fire;
      document.body.appendChild(app);

      const videoId = "dQw4w9WgXcQ";
      const res = await dispatchAddToQueueOnYtdApp(videoId, document);
      expect(res).toEqual({ ok: true });
      expect(fire).toHaveBeenCalledTimes(1);
      expect(fire).toHaveBeenCalledWith("yt-action", {
        actionName: "yt-service-request",
        args: [app, buildAddToQueueCommand(videoId)],
        optionalAction: false,
        returnValue: [],
      });
    });

    it("Tier 2: returns rejection error when app.fire throws", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      app.fire = mock(() => {
        throw new Error("fire failed");
      });
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(res).toEqual({
        ok: false,
        error: "YouTube rejected the queue command.",
      });
    });

    it("Tier 3: refuses unupgraded <ytd-app> when resolveCommand and fire are absent", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const onAction = mock(() => {});
      app.addEventListener("yt-action", onAction);
      document.body.appendChild(app);

      const res = await dispatchAddToQueueOnYtdApp("dQw4w9WgXcQ", document);
      expect(res).toEqual({
        ok: false,
        error: "YouTube page is not ready. Try again.",
      });
      expect(onAction).not.toHaveBeenCalled();
    });

    it("Tier 3: dispatches yt-action CustomEvent on upgraded <ytd-app> when resolveCommand and fire are absent", async () => {
      class MockUpgradedYtdApp extends HTMLElement {}
      const app = document.createElement("ytd-app") as YtdAppElement;
      // Simulate Polymer custom-element upgrade by giving the element a subclass constructor
      Object.setPrototypeOf(app, MockUpgradedYtdApp.prototype);

      let capturedEvent: CustomEvent | null = null;
      app.addEventListener("yt-action", (e) => {
        capturedEvent = e as CustomEvent;
      });
      document.body.appendChild(app);

      const videoId = "dQw4w9WgXcQ";
      const res = await dispatchAddToQueueOnYtdApp(videoId, document);
      expect(res).toEqual({ ok: true });
      expect(capturedEvent).not.toBeNull();
      expect(capturedEvent!.bubbles).toBe(true);
      expect(capturedEvent!.composed).toBe(true);
      expect(capturedEvent!.detail).toEqual({
        actionName: "yt-service-request",
        args: [app, buildAddToQueueCommand(videoId)],
        optionalAction: false,
        returnValue: [],
      });
    });
  });

  describe("Isolated <-> MAIN bridge protocol", () => {
    it("completes round-trip from requestAddToYouTubeQueue through registerYouTubeQueueBridge", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const resolveCommand = mock(() => {});
      app.resolveCommand = resolveCommand;
      document.body.appendChild(app);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const res = await requestAddToYouTubeQueue("dQw4w9WgXcQ", 500);
      expect(res).toEqual({ ok: true });
      expect(resolveCommand).toHaveBeenCalledTimes(1);
    });

    it("stops handling requests after registerYouTubeQueueBridge cleanup is called", async () => {
      const app = document.createElement("ytd-app") as YtdAppElement;
      const resolveCommand = mock(() => {});
      app.resolveCommand = resolveCommand;
      document.body.appendChild(app);

      const unsubscribe = registerYouTubeQueueBridge(window, document);
      unsubscribe();

      const res = await requestAddToYouTubeQueue("dQw4w9WgXcQ", 50);
      expect(res).toEqual({
        ok: false,
        error: "YouTube queue bridge timed out. Reload the tab and try again.",
      });
      expect(resolveCommand).not.toHaveBeenCalled();
    });

    it("rejects invalid videoId immediately in client without dispatching request event", async () => {
      const requestListener = mock(() => {});
      window.addEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, requestListener);
      try {
        const res = await requestAddToYouTubeQueue("invalid id!", 200);
        expect(res).toEqual({
          ok: false,
          error: "Invalid YouTube video ID.",
        });
        expect(requestListener).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, requestListener);
      }
    });

    it("ignores non-CustomEvent and mismatched requestId responses, then normalizes matching error", async () => {
      const handler = (event: Event) => {
        const { requestId } = (event as CustomEvent).detail as { requestId: string };
        // Non-CustomEvent should be ignored
        window.dispatchEvent(new Event(YOUTUBE_QUEUE_RESPONSE_EVENT));
        // Wrong requestId should be ignored
        window.dispatchEvent(
          new CustomEvent(YOUTUBE_QUEUE_RESPONSE_EVENT, {
            detail: { requestId: "wrong-id", ok: true },
          }),
        );
        // Matching requestId with oversized whitespace-padded error
        const longError = `   ${"E".repeat(250)}   `;
        window.dispatchEvent(
          new CustomEvent(YOUTUBE_QUEUE_RESPONSE_EVENT, {
            detail: { requestId, ok: false, error: longError },
          }),
        );
      };

      window.addEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, handler);
      try {
        const res = await requestAddToYouTubeQueue("dQw4w9WgXcQ", 500);
        expect(res.ok).toBe(false);
        expect(res.error).toBe("E".repeat(200));
        expect(res.error?.length).toBe(200);
      } finally {
        window.removeEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, handler);
      }
    });

    it("normalizes empty or non-string error payloads to default message", async () => {
      const handler = (event: Event) => {
        const { requestId } = (event as CustomEvent).detail as { requestId: string };
        window.dispatchEvent(
          new CustomEvent(YOUTUBE_QUEUE_RESPONSE_EVENT, {
            detail: { requestId, ok: false, error: "   " },
          }),
        );
      };

      window.addEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, handler);
      try {
        const res = await requestAddToYouTubeQueue("dQw4w9WgXcQ", 500);
        expect(res).toEqual({
          ok: false,
          error: "Could not add video to YouTube queue.",
        });
      } finally {
        window.removeEventListener(YOUTUBE_QUEUE_REQUEST_EVENT, handler);
      }
    });

    it("resolves with timeout error when no bridge responds within timeoutMs", async () => {
      const res = await requestAddToYouTubeQueue("dQw4w9WgXcQ", 40);
      expect(res).toEqual({
        ok: false,
        error: "YouTube queue bridge timed out. Reload the tab and try again.",
      });
    });
  });

  describe("CLOSE_YOUTUBE_DROPDOWN_EVENT bridge", () => {
    interface IronDropdownElement extends HTMLElement {
      close?: () => void;
      cancel?: () => void;
    }

    it("calls dropdown.close() and cancels the event when dispatched on tp-yt-iron-dropdown", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      const close = mock(() => {});
      const cancel = mock(() => {});
      dropdown.close = close;
      dropdown.cancel = cancel;
      document.body.appendChild(dropdown);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const event = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      const notCanceled = dropdown.dispatchEvent(event);

      expect(close).toHaveBeenCalledTimes(1);
      expect(cancel).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
      expect(notCanceled).toBe(false);
    });

    it("resolves ancestor tp-yt-iron-dropdown via closest() and falls back to [opened] querySelector", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      dropdown.setAttribute("opened", "");
      const child = document.createElement("div");
      dropdown.appendChild(child);
      const close = mock(() => {});
      dropdown.close = close;
      document.body.appendChild(dropdown);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const childEvent = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      expect(child.dispatchEvent(childEvent)).toBe(false);
      expect(childEvent.defaultPrevented).toBe(true);
      expect(close).toHaveBeenCalledTimes(1);

      const docEvent = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      expect(document.dispatchEvent(docEvent)).toBe(false);
      expect(docEvent.defaultPrevented).toBe(true);
      expect(close).toHaveBeenCalledTimes(2);
    });

    it("falls back to dropdown.cancel() when dropdown.close is missing", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      const cancel = mock(() => {});
      dropdown.cancel = cancel;
      document.body.appendChild(dropdown);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const event = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      const notCanceled = dropdown.dispatchEvent(event);

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
      expect(notCanceled).toBe(false);
    });

    it("does not cancel the event when neither .close nor .cancel is available or when no dropdown exists", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      document.body.appendChild(dropdown);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const eventOnDropdown = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      expect(dropdown.dispatchEvent(eventOnDropdown)).toBe(true);
      expect(eventOnDropdown.defaultPrevented).toBe(false);

      dropdown.remove();
      const eventWithoutDropdown = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      expect(document.dispatchEvent(eventWithoutDropdown)).toBe(true);
      expect(eventWithoutDropdown.defaultPrevented).toBe(false);
    });

    it("catches exceptions thrown by close()/cancel() and does not cancel the event", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      dropdown.close = mock(() => {
        throw new Error("polymer close failed");
      });
      document.body.appendChild(dropdown);

      cleanupBridge = registerYouTubeQueueBridge(window, document);

      const event = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      expect(dropdown.dispatchEvent(event)).toBe(true);
      expect(event.defaultPrevented).toBe(false);
    });

    it("removes the CLOSE_YOUTUBE_DROPDOWN_EVENT listener when cleanup is called", () => {
      const dropdown = document.createElement("tp-yt-iron-dropdown") as IronDropdownElement;
      const close = mock(() => {});
      dropdown.close = close;
      document.body.appendChild(dropdown);

      const unsubscribe = registerYouTubeQueueBridge(window, document);
      unsubscribe();

      const event = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      const notCanceled = dropdown.dispatchEvent(event);

      expect(close).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
      expect(notCanceled).toBe(true);
    });
  });
});
