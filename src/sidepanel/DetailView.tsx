import { useEffect, useRef, useState } from "react";
import type { AddToYouTubeQueueResponse, QueueJob } from "../shared/types";
import {
  getDisplayTitle,
  getStageLabel,
  hasFallback,
  VerdictBadge,
  VideoThumbnail,
} from "./MasterList";

type QueueActionState = "idle" | "adding" | "added" | "error";

export interface DetailViewProps {
  job: QueueJob;
  pendingJobs: QueueJob[];
  onBack: () => void;
  onOpenOptions: () => void;
  canAddToYouTubeQueue: boolean;
  onAddToYouTubeQueue: (videoId: string) => Promise<AddToYouTubeQueueResponse>;
}

export function DetailView({
  job,
  pendingJobs,
  onBack,
  onOpenOptions,
  canAddToYouTubeQueue,
  onAddToYouTubeQueue,
}: DetailViewProps) {
  const [queueActionState, setQueueActionState] =
    useState<QueueActionState>("idle");
  const [queueActionError, setQueueActionError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const actionSeqRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearResetTimer = () => {
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      actionSeqRef.current += 1;
      clearResetTimer();
    };
  }, []);

  useEffect(() => {
    actionSeqRef.current += 1;
    clearResetTimer();
    setQueueActionState("idle");
    setQueueActionError(null);
  }, [job.jobId]);

  const handleAddToQueue = async () => {
    if (!canAddToYouTubeQueue || queueActionState === "adding") return;
    clearResetTimer();
    const seq = ++actionSeqRef.current;
    setQueueActionState("adding");
    setQueueActionError(null);

    try {
      const response = await onAddToYouTubeQueue(job.video.videoId);
      if (!mountedRef.current || seq !== actionSeqRef.current) return;

      if (response.ok) {
        setQueueActionState("added");
        resetTimerRef.current = setTimeout(() => {
          resetTimerRef.current = null;
          if (!mountedRef.current || seq !== actionSeqRef.current) return;
          setQueueActionState("idle");
        }, 2000);
      } else {
        setQueueActionState("error");
        setQueueActionError(
          response.error || "Could not add video to YouTube queue.",
        );
      }
    } catch {
      if (!mountedRef.current || seq !== actionSeqRef.current) return;
      setQueueActionState("error");
      setQueueActionError("Could not add video to YouTube queue.");
    }
  };

  const isQueueButtonDisabled =
    !canAddToYouTubeQueue || queueActionState === "adding";
  const queueButtonLabel =
    queueActionState === "adding"
      ? "Adding…"
      : queueActionState === "added"
        ? "Added ✓"
        : "Add to queue";

  const result = job.result;
  const activePendingJob =
    pendingJobs.find(
      (item) => item.stage === "fetching" || item.stage === "analyzing",
    ) ?? pendingJobs[0];
  const queuedOnlyCount = pendingJobs.filter(
    (item) => item.stage === "queued",
  ).length;
  const showFallbackBanner = hasFallback(result);
  const fallbackReasons = result?.fallback?.reasons ?? [];

  return (
    <div
      data-testid="detail-view"
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "100vh",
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
          <button
            type="button"
            data-testid="detail-back-button"
            onClick={onBack}
            style={{
              background: "#282A2E",
              color: "#E3E3E3",
              border: "1px solid #444746",
              borderRadius: 8,
              padding: "5px 10px",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            ← Back
          </button>

          <button
            type="button"
            data-testid="open-options-button"
            aria-label="Settings"
            title="Settings"
            onClick={onOpenOptions}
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
        </header>

        {pendingJobs.length > 0 && activePendingJob && (
          <button
            type="button"
            data-testid="background-queue-strip"
            onClick={onBack}
            style={{
              width: "100%",
              textAlign: "left",
              backgroundColor: "#1E2A4A",
              color: "#D3E3FD",
              border: "none",
              borderBottom: "1px solid #444746",
              padding: "8px 12px",
              fontSize: "0.75rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              ⏳ {getStageLabel(activePendingJob.stage)} · {getDisplayTitle(activePendingJob.video)}
            </span>
            {queuedOnlyCount > 0 && (
              <span style={{ flexShrink: 0, fontWeight: 600 }}>
                +{queuedOnlyCount} queued
              </span>
            )}
          </button>
        )}
      </div>

      <main
        style={{
          padding: 12,
          // Reserve room so the floating Back button never covers the last content
          paddingBottom: 64,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <VideoThumbnail
          videoId={job.video.videoId}
          title={getDisplayTitle(job.video)}
          width="100%"
          height={180}
        />

        <div>
          <h1
            style={{
              margin: 0,
              fontSize: "0.9375rem",
              fontWeight: 600,
              lineHeight: 1.4,
              color: "#E3E3E3",
            }}
          >
            {getDisplayTitle(job.video)}
          </h1>

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              marginTop: 8,
            }}
          >
            {result && <VerdictBadge verdict={result.verdict} />}

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: 6,
                marginLeft: "auto",
              }}
            >
              <button
                type="button"
                data-testid="add-to-youtube-queue-button"
                disabled={isQueueButtonDisabled}
                aria-busy={queueActionState === "adding"}
                title={
                  canAddToYouTubeQueue
                    ? "Add to YouTube watch queue"
                    : "Switch to a YouTube tab to add to queue"
                }
                onClick={() => {
                  void handleAddToQueue();
                }}
                style={{
                  background:
                    queueActionState === "added" ? "#1B3B2B" : "#282A2E",
                  color:
                    queueActionState === "added" ? "#6DD58C" : "#E3E3E3",
                  border:
                    queueActionState === "added"
                      ? "1px solid #3C7A57"
                      : "1px solid #444746",
                  borderRadius: 8,
                  padding: "4px 10px",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  opacity: isQueueButtonDisabled ? 0.5 : 1,
                  cursor: isQueueButtonDisabled ? "not-allowed" : "pointer",
                }}
              >
                {queueButtonLabel}
              </button>

              <a
                href={job.video.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "#A8C7FA",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Open on YouTube ↗
              </a>
            </div>
          </div>

          {queueActionState === "error" && queueActionError && (
            <div
              role="alert"
              data-testid="add-to-queue-error"
              style={{
                marginTop: 6,
                fontSize: "0.75rem",
                color: "#F28B82",
                lineHeight: 1.4,
              }}
            >
              {queueActionError}
            </div>
          )}
        </div>

        {showFallbackBanner && (
          <div
            data-testid="fallback-banner"
            style={{
              backgroundColor: "#2C240E",
              border: "1px solid #5C4B16",
              borderRadius: 10,
              padding: "10px 12px",
              fontSize: "0.75rem",
              color: "#FDE293",
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              Fallback mode used
            </div>
            {fallbackReasons.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {fallbackReasons.map((reason, index) => (
                  <li key={`${reason}-${index}`}>{reason}</li>
                ))}
              </ul>
            ) : (
              <div>Local extractive or heuristic fallback was used for this summary.</div>
            )}
          </div>
        )}

        {result && (
          <section
            style={{
              backgroundColor: "#1E1F22",
              border: "1px solid #444746",
              borderRadius: 12,
              padding: 12,
            }}
          >
            <div
              style={{
                fontSize: "0.6875rem",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                color: "#A8C7FA",
                marginBottom: 6,
              }}
            >
              Summary
            </div>
            <p
              style={{
                margin: 0,
                fontSize: "0.8125rem",
                lineHeight: 1.55,
                color: "#E3E3E3",
                whiteSpace: "pre-wrap",
              }}
            >
              {result.directAnswer}
            </p>
          </section>
        )}

        {result && result.keyMoments.length > 0 && (
          <section
            style={{
              backgroundColor: "#1E1F22",
              border: "1px solid #444746",
              borderRadius: 12,
              padding: 12,
            }}
          >
            <div
              style={{
                fontSize: "0.6875rem",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                color: "#A8C7FA",
                marginBottom: 8,
              }}
            >
              Timeline
            </div>
            <ul
              data-testid="key-moments-list"
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {result.keyMoments.map((moment, idx) => (
                <li
                  key={`${moment.seconds}-${idx}`}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    fontSize: "0.75rem",
                    lineHeight: 1.45,
                    color: "#E3E3E3",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                      fontSize: "0.6875rem",
                      color: "#A8C7FA",
                      backgroundColor: "#282A2E",
                      padding: "1px 6px",
                      borderRadius: 6,
                      flexShrink: 0,
                    }}
                  >
                    {moment.timeLabel}
                  </span>
                  <span>{moment.text}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Always-reachable Back control, pinned to the panel's bottom-left */}
      <button
        type="button"
        data-testid="detail-floating-back-button"
        aria-label="Back to list"
        title="Back to list"
        onClick={onBack}
        style={{
          position: "fixed",
          left: 12,
          bottom: 12,
          zIndex: 30,
          background: "#282A2E",
          color: "#E3E3E3",
          border: "1px solid #5E5E5E",
          borderRadius: 999,
          padding: "8px 14px",
          fontSize: "0.8125rem",
          fontWeight: 600,
          cursor: "pointer",
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.5)",
        }}
      >
        ← Back
      </button>
    </div>
  );
}
