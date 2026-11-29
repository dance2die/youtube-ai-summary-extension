import type { EnqueueStatus } from "../shared/types";

export const TOAST_HOST_ID = "yt-ai-queue-toast-host";
export const TOAST_DURATION_MS = 3000;

const STATUS_MESSAGES: Record<EnqueueStatus, string> = {
  queued: "Queued for AI summary",
  "duplicate-queued": "Already in AI summary queue",
  "duplicate-ready": "Summary already ready",
};

const STATUS_ACCENTS: Record<EnqueueStatus, string> = {
  queued: "#6DD58C",
  "duplicate-queued": "#A8C7FA",
  "duplicate-ready": "#FCD34D",
};

let dismissTimer: ReturnType<typeof setTimeout> | null = null;

export function getToastMessage(status: EnqueueStatus): string {
  return STATUS_MESSAGES[status];
}

export function dismissQueueToast(): void {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }

  const existing = document.getElementById(TOAST_HOST_ID);
  if (existing) {
    existing.remove();
  }
}

export function showQueueToast(
  status: EnqueueStatus,
  title?: string,
  durationMs: number = TOAST_DURATION_MS,
): void {
  dismissQueueToast();

  const container = document.body ?? document.documentElement;
  if (!container) return;

  const host = document.createElement("div");
  host.id = TOAST_HOST_ID;
  host.style.position = "fixed";
  host.style.right = "20px";
  host.style.bottom = "20px";
  host.style.zIndex = "2147483647";
  host.style.pointerEvents = "none";

  const shadow = host.attachShadow({ mode: "open" });

  const accent = STATUS_ACCENTS[status];
  const style = document.createElement("style");
  style.textContent = `
    @keyframes ytai-toast-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .toast {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      max-width: 340px;
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(24, 24, 27, 0.94);
      color: #f4f4f5;
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
      font-family: Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 13px;
      line-height: 1.4;
      pointer-events: none;
      animation: ytai-toast-in 180ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
    @media (prefers-reduced-motion: reduce) {
      .toast {
        animation: none;
      }
    }
    .dot {
      width: 8px;
      height: 8px;
      margin-top: 5px;
      border-radius: 9999px;
      flex-shrink: 0;
      background: ${accent};
    }
    .body {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .status {
      font-weight: 600;
      color: #ffffff;
    }
    .title {
      font-size: 12px;
      color: #a1a1aa;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");

  const dot = document.createElement("span");
  dot.className = "dot";

  const body = document.createElement("div");
  body.className = "body";

  const statusEl = document.createElement("div");
  statusEl.className = "status";
  statusEl.textContent = getToastMessage(status);
  body.appendChild(statusEl);

  const trimmedTitle = title?.trim();
  if (trimmedTitle) {
    const titleEl = document.createElement("div");
    titleEl.className = "title";
    titleEl.textContent = trimmedTitle;
    body.appendChild(titleEl);
  }

  toast.appendChild(dot);
  toast.appendChild(body);
  shadow.appendChild(style);
  shadow.appendChild(toast);

  container.appendChild(host);

  dismissTimer = setTimeout(() => {
    dismissQueueToast();
  }, durationMs);
}
