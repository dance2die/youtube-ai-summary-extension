import { useCallback, useEffect, useMemo, useState } from "react";
import type { AddToYouTubeQueueResponse, ExtensionMessage } from "../shared/types";
import { DetailView } from "./DetailView";
import { isPendingStage, MasterList } from "./MasterList";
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
                color: "#A8C7FA",
              }}
            >
              ✦ AI Summaries
            </h1>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                data-testid="clear-queue-button"
                onClick={clearAll}
                style={{
                  background: "#282A2E",
                  color: "#E3E3E3",
                  border: "1px solid #444746",
                  borderRadius: 8,
                  padding: "4px 10px",
                  fontSize: "0.75rem",
                  cursor: "pointer",
                }}
              >
                Clear
              </button>

              <button
                type="button"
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
                  padding: "4px 8px",
                  fontSize: "0.875rem",
                }}
              >
                ⚙️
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
