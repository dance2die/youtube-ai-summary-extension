import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  AddToYouTubeQueueResponse,
  ExtensionMessage,
  QueueJob,
} from "../shared/types";
import { MasterList } from "./MasterList";
import { PendingStatusStrip } from "./PendingStatusStrip";
import { isPendingStage, SettingsIcon } from "./queue-primitives";
import "./sidepanel.css";
import { useActiveYouTubeTab } from "./useActiveYouTubeTab";
import { useExtensionSettings } from "./useExtensionSettings";
import { useSessionQueue } from "./useSessionQueue";
import { useTabZoom } from "./useTabZoom";

function isExpandableJob(job: QueueJob): boolean {
  return (job.stage === "ready" && Boolean(job.result)) || job.stage === "failed";
}

export function SidePanelApp() {
  useTabZoom();
  const { tabId, isYouTubeTab } = useActiveYouTubeTab();
  const settings = useExtensionSettings();
  const { queue, deleteJob, clearAll } = useSessionQueue();
  const [expandedJobIds, setExpandedJobIds] = useState<string[]>([]);
  const cardElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const triggerElementsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const pendingScrollAnchorRef = useRef<{
    jobId: string;
    previousTop: number;
  } | null>(null);
  const pendingFocusTriggerJobIdRef = useRef<string | null>(null);
  const pendingFocusAfterDeleteRef = useRef<{
    deletedJobId: string;
    fallbackJobIds: string[];
  } | null>(null);

  const registerCardRef = useCallback(
    (jobId: string, el: HTMLDivElement | null) => {
      if (el) {
        cardElementsRef.current.set(jobId, el);
      } else {
        cardElementsRef.current.delete(jobId);
      }
    },
    [],
  );

  const registerTriggerRef = useCallback(
    (jobId: string, el: HTMLButtonElement | null) => {
      if (el) {
        triggerElementsRef.current.set(jobId, el);
      } else {
        triggerElementsRef.current.delete(jobId);
      }
    },
    [],
  );

  // Prune stale or non-expandable IDs when queue changes.
  useEffect(() => {
    setExpandedJobIds((prev) => {
      if (prev.length === 0) return prev;
      const validIds = new Set(
        queue.jobs.filter(isExpandableJob).map((job) => job.jobId),
      );
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [queue.jobs]);

  // Multi-open -> single-open live switch: keep only the most recently expanded card.
  useEffect(() => {
    if (!settings.allowMultiExpand) {
      setExpandedJobIds((prev) =>
        prev.length > 1 ? [prev[prev.length - 1]!] : prev,
      );
    }
  }, [settings.allowMultiExpand]);

  const handleToggleExpand = useCallback(
    (jobId: string) => {
      setExpandedJobIds((prev) => {
        if (prev.includes(jobId)) {
          pendingFocusTriggerJobIdRef.current = jobId;
          return prev.filter((id) => id !== jobId);
        }
        if (settings.allowMultiExpand) {
          return [...prev, jobId];
        }
        if (prev.length > 0) {
          const targetEl = cardElementsRef.current.get(jobId);
          if (targetEl && typeof targetEl.getBoundingClientRect === "function") {
            pendingScrollAnchorRef.current = {
              jobId,
              previousTop: targetEl.getBoundingClientRect().top,
            };
          }
        }
        return [jobId];
      });
    },
    [settings.allowMultiExpand],
  );

  const handleCollapse = useCallback((jobId: string) => {
    pendingFocusTriggerJobIdRef.current = jobId;
    setExpandedJobIds((prev) => prev.filter((id) => id !== jobId));
  }, []);

  const handleDeleteJob = useCallback(
    (jobId: string) => {
      const cardEl = cardElementsRef.current.get(jobId);
      const activeEl =
        typeof document !== "undefined" ? document.activeElement : null;
      if (cardEl && activeEl && cardEl.contains(activeEl)) {
        const ordered = [...queue.jobs].sort(
          (a, b) => a.enqueuedAt - b.enqueuedAt,
        );
        const idx = ordered.findIndex((job) => job.jobId === jobId);
        const fallbackJobIds: string[] = [];
        if (idx >= 0) {
          if (idx + 1 < ordered.length) {
            fallbackJobIds.push(ordered[idx + 1]!.jobId);
          }
          if (idx - 1 >= 0) {
            fallbackJobIds.push(ordered[idx - 1]!.jobId);
          }
        }
        pendingFocusAfterDeleteRef.current = {
          deletedJobId: jobId,
          fallbackJobIds,
        };
      }
      deleteJob(jobId);
    },
    [deleteJob, queue.jobs],
  );

  // Scroll-jump compensation in single-open mode & focus restoration on collapse.
  useLayoutEffect(() => {
    const anchor = pendingScrollAnchorRef.current;
    if (anchor) {
      pendingScrollAnchorRef.current = null;
      const targetEl = cardElementsRef.current.get(anchor.jobId);
      if (targetEl && typeof targetEl.getBoundingClientRect === "function") {
        const newTop = targetEl.getBoundingClientRect().top;
        const delta = newTop - anchor.previousTop;
        if (delta !== 0 && typeof window.scrollBy === "function") {
          window.scrollBy({ top: delta, behavior: "instant" });
        } else if (
          (newTop < 0 || newTop > window.innerHeight) &&
          typeof targetEl.scrollIntoView === "function"
        ) {
          targetEl.scrollIntoView({ block: "nearest" });
        }
      }
    }

    const focusJobId = pendingFocusTriggerJobIdRef.current;
    if (focusJobId) {
      pendingFocusTriggerJobIdRef.current = null;
      triggerElementsRef.current.get(focusJobId)?.focus();
    }
  }, [expandedJobIds]);

  // Restore focus to next/previous card or header area when a focused card is deleted.
  useLayoutEffect(() => {
    const pending = pendingFocusAfterDeleteRef.current;
    if (!pending) return;
    const stillPresent = queue.jobs.some(
      (job) => job.jobId === pending.deletedJobId,
    );
    if (stillPresent) return;

    pendingFocusAfterDeleteRef.current = null;
    for (const candidateId of pending.fallbackJobIds) {
      const trigger = triggerElementsRef.current.get(candidateId);
      if (trigger) {
        trigger.focus();
        return;
      }
      const cardBtn = cardElementsRef.current
        .get(candidateId)
        ?.querySelector("button");
      if (cardBtn instanceof HTMLElement) {
        cardBtn.focus();
        return;
      }
    }
    settingsButtonRef.current?.focus();
  }, [queue.jobs]);

  const pendingJobs = useMemo(
    () =>
      queue.jobs
        .filter((job) => isPendingStage(job.stage))
        .sort((a, b) => a.enqueuedAt - b.enqueuedAt),
    [queue.jobs],
  );

  const handleJumpToPendingJob = useCallback((jobId: string) => {
    const target = cardElementsRef.current.get(jobId);
    if (!target || typeof target.scrollIntoView !== "function") return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "nearest",
    });
  }, []);

  const handleOpenOptions = useCallback(() => {
    if (typeof chrome !== "undefined") {
      chrome.runtime?.openOptionsPage?.();
    }
  }, []);

  const handleAddToYouTubeQueue = useCallback(
    async (videoId: string): Promise<AddToYouTubeQueueResponse> => {
      if (!isYouTubeTab || tabId === null) {
        return {
          ok: false,
          error: "Switch to a YouTube tab to add to queue.",
        };
      }
      if (typeof chrome === "undefined" || !chrome.tabs?.sendMessage) {
        return {
          ok: false,
          error: "YouTube tab isn't ready — reload it and try again.",
        };
      }
      try {
        const response = (await chrome.tabs.sendMessage(
          tabId,
          { type: "ADD_TO_YOUTUBE_QUEUE", videoId } satisfies ExtensionMessage,
          { frameId: 0 },
        )) as unknown;

        if (
          response &&
          typeof response === "object" &&
          typeof (response as AddToYouTubeQueueResponse).ok === "boolean"
        ) {
          const typed = response as AddToYouTubeQueueResponse;
          if (typed.ok) {
            return { ok: true };
          }
          return {
            ok: false,
            error:
              typeof typed.error === "string" && typed.error.trim().length > 0
                ? typed.error.trim()
                : "Could not add video to YouTube queue.",
          };
        }

        return {
          ok: false,
          error: "Could not add video to YouTube queue.",
        };
      } catch {
        return {
          ok: false,
          error: "YouTube tab isn't ready — reload it and try again.",
        };
      }
    },
    [isYouTubeTab, tabId],
  );

  return (
    <div
      style={{
        fontFamily: "'Google Sans', 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#131314",
        color: "#E3E3E3",
        width: "100%",
        minHeight: "100vh",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "10px 12px",
            backgroundColor: "#131314",
            borderBottom: "1px solid #444746",
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: "0.9375rem",
              fontWeight: 600,
              color: "#E3E3E3",
              display: "flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <img
              src="/icon/32.png"
              width={18}
              height={18}
              alt=""
              aria-hidden="true"
              style={{ display: "block", flexShrink: 0, borderRadius: 4 }}
            />
            <span>Local AI Summaries</span>
          </h1>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="ytai-btn"
              data-testid="clear-queue-button"
              disabled={queue.jobs.length === 0}
              onClick={clearAll}
              style={{
                background: "#282A2E",
                color: "#E3E3E3",
                border: "1px solid #444746",
                borderRadius: 8,
                padding: "4px 10px",
                fontSize: "0.75rem",
                opacity: queue.jobs.length === 0 ? 0.45 : 1,
                cursor: queue.jobs.length === 0 ? "not-allowed" : "pointer",
              }}
            >
              Clear
            </button>

            <button
              ref={settingsButtonRef}
              type="button"
              className="ytai-icon-btn"
              data-testid="open-options-button"
              aria-label="Settings"
              title="Settings"
              onClick={handleOpenOptions}
              style={{
                background: "transparent",
                border: "1px solid #444746",
                borderRadius: 8,
                color: "#E3E3E3",
                cursor: "pointer",
                padding: "5px 7px",
              }}
            >
              <SettingsIcon size={15} />
            </button>
          </div>
        </header>

        <PendingStatusStrip
          pendingJobs={pendingJobs}
          onJumpToJob={handleJumpToPendingJob}
        />
      </div>

      <MasterList
        jobs={queue.jobs}
        expandedJobIds={expandedJobIds}
        onToggleExpand={handleToggleExpand}
        onCollapse={handleCollapse}
        onDeleteJob={handleDeleteJob}
        onOpenOptions={handleOpenOptions}
        canAddToYouTubeQueue={isYouTubeTab && tabId !== null}
        onAddToYouTubeQueue={handleAddToYouTubeQueue}
        registerCardRef={registerCardRef}
        registerTriggerRef={registerTriggerRef}
      />
    </div>
  );
}
