import type { AddToYouTubeQueueResponse } from "../shared/types";
import { isValidYouTubeVideoId } from "../shared/youtube-url";
import {
  YOUTUBE_QUEUE_REQUEST_EVENT,
  YOUTUBE_QUEUE_RESPONSE_EVENT,
} from "./youtube-queue-bridge";

const DEFAULT_ERROR_MESSAGE = "Could not add video to YouTube queue.";
const TIMEOUT_ERROR_MESSAGE =
  "YouTube queue bridge timed out. Reload the tab and try again.";
const MAX_ERROR_LENGTH = 200;

/**
 * Isolated-world client that requests the MAIN-world bridge to add `videoId`
 * to YouTube's native Watch Queue, with `crypto.randomUUID()` correlation,
 * strict response normalization, and a bounded timeout.
 */
export function requestAddToYouTubeQueue(
  videoId: string,
  timeoutMs = 3000,
  targetWindow: Window = window,
): Promise<AddToYouTubeQueueResponse> {
  if (!isValidYouTubeVideoId(videoId)) {
    return Promise.resolve({ ok: false, error: "Invalid YouTube video ID." });
  }

  const requestId = crypto.randomUUID();

  return new Promise<AddToYouTubeQueueResponse>((resolve) => {
    let settled = false;

    const cleanup = () => {
      targetWindow.removeEventListener(YOUTUBE_QUEUE_RESPONSE_EVENT, onResponse);
      clearTimeout(timer);
    };

    const finish = (response: AddToYouTubeQueueResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(response);
    };

    const onResponse = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail = event.detail as Record<string, unknown> | null;
      if (!detail || typeof detail !== "object") return;
      if (detail.requestId !== requestId) return;

      if (detail.ok === true) {
        finish({ ok: true });
        return;
      }

      const rawError = detail.error;
      const error =
        typeof rawError === "string" && rawError.trim().length > 0
          ? rawError.trim().slice(0, MAX_ERROR_LENGTH)
          : DEFAULT_ERROR_MESSAGE;
      finish({ ok: false, error });
    };

    targetWindow.addEventListener(YOUTUBE_QUEUE_RESPONSE_EVENT, onResponse);

    const timer = setTimeout(() => {
      finish({ ok: false, error: TIMEOUT_ERROR_MESSAGE });
    }, timeoutMs);

    targetWindow.dispatchEvent(
      new CustomEvent(YOUTUBE_QUEUE_REQUEST_EVENT, {
        detail: { requestId, videoId },
      }),
    );
  });
}
