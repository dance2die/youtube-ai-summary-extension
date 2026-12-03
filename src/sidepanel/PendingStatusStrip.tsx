import type { QueueJob } from "../shared/types";
import {
  getDisplayTitle,
  getStageLabel,
  HourglassIcon,
} from "./queue-primitives";

export interface PendingStatusStripProps {
  pendingJobs: QueueJob[];
  onJumpToJob: (jobId: string) => void;
}

export function PendingStatusStrip({
  pendingJobs,
  onJumpToJob,
}: PendingStatusStripProps) {
  if (pendingJobs.length === 0) return null;

  const activePendingJob =
    pendingJobs.find(
      (item) => item.stage === "fetching" || item.stage === "analyzing",
    ) ?? pendingJobs[0];
  if (!activePendingJob) return null;

  const queuedOnlyCount = pendingJobs.filter(
    (item) => item.stage === "queued",
  ).length;

  return (
    <button
      type="button"
      className="ytai-queue-strip"
      data-testid="background-queue-strip"
      onClick={() => onJumpToJob(activePendingJob.jobId)}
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
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          minWidth: 0,
        }}
      >
        <HourglassIcon size={13} />
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {getStageLabel(activePendingJob.stage)} ·{" "}
          {getDisplayTitle(activePendingJob.video)}
        </span>
      </span>
      {queuedOnlyCount > 0 && (
        <span style={{ flexShrink: 0, fontWeight: 600 }}>
          +{queuedOnlyCount} queued
        </span>
      )}
    </button>
  );
}
