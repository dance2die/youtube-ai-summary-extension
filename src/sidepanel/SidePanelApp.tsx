import { useCallback, useEffect, useMemo, useState } from "react";
import type { AddToYouTubeQueueResponse, ExtensionMessage } from "../shared/types";
import { DetailView } from "./DetailView";
import { isPendingStage, MasterList } from "./MasterList";
import "./sidepanel.css";
import { useActiveYouTubeTab } from "./useActiveYouTubeTab";
import { useSessionQueue } from "./useSessionQueue";
import { useTabZoom } from "./useTabZoom";

export function SidePanelApp() {
  useTabZoom();
  const { tabId, isYouTubeTab } = useActiveYouTubeTab();
  const { queue, deleteJob, clearAll } = useSessionQueue();
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    return (
      queue.jobs.find(
        (job) => job.jobId === selectedJobId && job.stage === "ready",
      ) ?? null
    );
  }, [queue.jobs, selectedJobId]);

  useEffect(() => {
    if (selectedJobId !== null && !selectedJob) {
      setSelectedJobId(null);
    }
  }, [selectedJobId, selectedJob]);

  // Alt+ArrowLeft (browser-style "back") returns from Detail to Master.
  // Only listens while Detail is open, so Master view never intercepts it.
  useEffect(() => {
    if (!selectedJob) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const isAltLeftOnly =
        event.key === "ArrowLeft" &&
        event.altKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.metaKey;
      if (!isAltLeftOnly) return;
      event.preventDefault();
      setSelectedJobId(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedJob]);

  const pendingJobs = useMemo(
    () =>
      queue.jobs
        .filter((job) => isPendingStage(job.stage))
        .sort((a, b) => a.enqueuedAt - b.enqueuedAt),
    [queue.jobs],
  );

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
      {selectedJob ? (
        <DetailView
          job={selectedJob}
          pendingJobs={pendingJobs}
          onBack={() => setSelectedJobId(null)}
          onOpenOptions={handleOpenOptions}
          canAddToYouTubeQueue={isYouTubeTab && tabId !== null}
          onAddToYouTubeQueue={handleAddToYouTubeQueue}
        />
      ) : (
        <>
          <header
            style={{
              position: "sticky",
              top: 0,
              zIndex: 20,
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
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ display: "block" }}
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </header>

          <MasterList
            jobs={queue.jobs}
            onSelectJob={setSelectedJobId}
            onDeleteJob={deleteJob}
          />
        </>
      )}
    </div>
  );
}
