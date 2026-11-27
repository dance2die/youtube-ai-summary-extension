import { useCallback, useEffect, useMemo, useState } from "react";
import { DetailView } from "./DetailView";
import { isPendingStage, MasterList } from "./MasterList";
import { useSessionQueue } from "./useSessionQueue";
import { useTabZoom } from "./useTabZoom";

export function SidePanelApp() {
  useTabZoom();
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
