import { useEffect, useState } from "react";
import type {
  AnalysisResult,
  JobStage,
  QueueJob,
  VerdictType,
  VideoMetadata,
} from "../shared/types";
import { getThumbnailUrl } from "../shared/youtube-url";

export function isPendingStage(stage: JobStage): boolean {
  return stage === "queued" || stage === "fetching" || stage === "analyzing";
}

export function getStageLabel(stage: JobStage): string {
  switch (stage) {
    case "queued":
      return "Queued";
    case "fetching":
      return "Fetching captions…";
    case "analyzing":
      return "Analyzing…";
    case "ready":
      return "Ready";
    case "failed":
      return "Failed";
  }
}

export function hasFallback(result: AnalysisResult | undefined): boolean {
  if (!result?.fallback) return false;
  return (
    result.fallback.reasons.length > 0 ||
    result.fallback.verdictSource === "fallback" ||
    result.fallback.summarySource === "extractive"
  );
}

/** Title to render; a neutral placeholder while the real title is still unknown. */
export function getDisplayTitle(video: Pick<VideoMetadata, "title">): string {
  return video.title.trim() || "YouTube video";
}

const VERDICT_STYLES: Record<VerdictType, { bg: string; fg: string }> = {
  CONFIRMED: { bg: "#123823", fg: "#6DD58C" },
  EXAGGERATED: { bg: "#3B2E00", fg: "#FDE293" },
  "MYTH / CLICKBAIT": { bg: "#3D1B1A", fg: "#F2B8B5" },
  SPOILER: { bg: "#1E2A4A", fg: "#A8C7FA" },
};

export function VerdictBadge({ verdict }: { verdict: VerdictType }) {
  const palette = VERDICT_STYLES[verdict];
  return (
    <span
      data-testid="verdict-badge"
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: "0.6875rem",
        fontWeight: 600,
        letterSpacing: "0.02em",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      {verdict}
    </span>
  );
}

export function VideoThumbnail({
  videoId,
  title,
  width,
  height,
}: {
  videoId: string;
  title: string;
  width: number | string;
  height: number | string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [videoId]);

  if (imgError) {
    return (
      <div
        data-testid="thumbnail-placeholder"
        aria-label={title}
        style={{
          width,
          height,
          borderRadius: 8,
          backgroundColor: "#282A2E",
          border: "1px solid #444746",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#9AA0A6",
          fontSize: "0.6875rem",
          flexShrink: 0,
          userSelect: "none",
        }}
      >
        No preview
      </div>
    );
  }

  return (
    <img
      src={getThumbnailUrl(videoId)}
      alt={title}
      onError={() => setImgError(true)}
      style={{
        width,
        height,
        borderRadius: 8,
        objectFit: "cover",
        display: "block",
        backgroundColor: "#282A2E",
        flexShrink: 0,
      }}
    />
  );
}

export interface MasterListProps {
  jobs: QueueJob[];
  onSelectJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
}

export function MasterList({
  jobs,
  onSelectJob,
  onDeleteJob,
}: MasterListProps) {
  if (jobs.length === 0) {
    return (
      <div
        data-testid="empty-state"
        style={{
          padding: "32px 16px",
          textAlign: "center",
          color: "#C4C7C5",
          fontSize: "0.8125rem",
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "#E3E3E3", marginBottom: 6 }}>
          No summaries yet
        </div>
        <div>
          Queue a YouTube video from the 3-dot or right-click menu to generate a
          local AI summary.
        </div>
      </div>
    );
  }

  const orderedJobs = [...jobs].sort((a, b) => a.enqueuedAt - b.enqueuedAt);

  return (
    <div
      data-testid="master-list"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 12,
      }}
    >
      {orderedJobs.map((job) => {
        if (isPendingStage(job.stage)) {
          return (
            <div
              key={job.jobId}
              data-testid={`job-item-${job.jobId}`}
              style={{
                backgroundColor: "#1E1F22",
                border: "1px solid #444746",
                borderRadius: 12,
                padding: 10,
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
              }}
            >
              <VideoThumbnail
                videoId={job.video.videoId}
                title={getDisplayTitle(job.video)}
                width={96}
                height={54}
              />

              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "#E3E3E3",
                    lineHeight: 1.35,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                  }}
                >
                  {getDisplayTitle(job.video)}
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: "0.75rem",
                    color: "#A8C7FA",
                  }}
                >
                  <span className="ytai-pulse-dot" aria-hidden="true" />
                  <span>{getStageLabel(job.stage)}</span>
                </div>
              </div>
            </div>
          );
        }

        const isReady = job.stage === "ready" && Boolean(job.result);
        const showFallbackBadge = isReady && hasFallback(job.result);

        return (
          <div
            key={job.jobId}
            data-testid={`job-item-${job.jobId}`}
            className={isReady ? "ytai-card--ready" : undefined}
            role={isReady ? "button" : undefined}
            tabIndex={isReady ? 0 : undefined}
            onClick={isReady ? () => onSelectJob(job.jobId) : undefined}
            onKeyDown={
              isReady
                ? (e) => {
                    if ((e.target as HTMLElement | null)?.closest("button")) {
                      return;
                    }
                    if (e.key === "Enter" || e.key === " ") {
                      if (e.key === " ") {
                        e.preventDefault();
                      }
                      onSelectJob(job.jobId);
                    }
                  }
                : undefined
            }
            style={{
              backgroundColor: "#1E1F22",
              border: "1px solid #444746",
              borderRadius: 12,
              padding: 10,
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
              cursor: isReady ? "pointer" : "default",
            }}
          >
            <VideoThumbnail
              videoId={job.video.videoId}
              title={getDisplayTitle(job.video)}
              width={96}
              height={54}
            />

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "#E3E3E3",
                    lineHeight: 1.35,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                  }}
                >
                  {getDisplayTitle(job.video)}
                </div>

                <button
                  type="button"
                  className="ytai-delete-btn"
                  data-testid={`delete-job-${job.jobId}`}
                  aria-label={`Delete ${getDisplayTitle(job.video)}`}
                  title="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteJob(job.jobId);
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#C4C7C5",
                    cursor: "pointer",
                    fontSize: "1rem",
                    lineHeight: 1,
                    padding: "2px 4px",
                    borderRadius: 6,
                    flexShrink: 0,
                  }}
                >
                  ×
                </button>
              </div>

              {isReady && job.result ? (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 6,
                  }}
                >
                  <VerdictBadge verdict={job.result.verdict} />
                  {showFallbackBadge && (
                    <span
                      data-testid="fallback-badge"
                      style={{
                        display: "inline-block",
                        padding: "2px 6px",
                        borderRadius: 999,
                        fontSize: "0.625rem",
                        fontWeight: 600,
                        backgroundColor: "#282A2E",
                        color: "#FDE293",
                        border: "1px solid #5C4B16",
                      }}
                    >
                      Fallback
                    </span>
                  )}
                </div>
              ) : (
                <div
                  data-testid="failure-message"
                  style={{
                    marginTop: 6,
                    fontSize: "0.75rem",
                    color: "#F2B8B5",
                    lineHeight: 1.35,
                  }}
                >
                  {job.error || "Analysis failed"}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
