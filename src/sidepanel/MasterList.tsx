import type { AddToYouTubeQueueResponse, QueueJob } from "../shared/types";
import { QueueCard } from "./QueueCard";
import { sortQueueJobs } from "./queue-primitives";

export {
  getDisplayTitle,
  getStageLabel,
  hasFallback,
  isPendingStage,
  VerdictBadge,
  VideoThumbnail,
} from "./queue-primitives";

export interface MasterListProps {
  jobs: QueueJob[];
  expandedJobIds: string[];
  onToggleExpand: (jobId: string) => void;
  onCollapse: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
  onOpenOptions: () => void;
  canAddToYouTubeQueue: boolean;
  onAddToYouTubeQueue: (videoId: string) => Promise<AddToYouTubeQueueResponse>;
  registerCardRef?: (jobId: string, el: HTMLDivElement | null) => void;
  registerTriggerRef?: (jobId: string, el: HTMLButtonElement | null) => void;
}

export function MasterList({
  jobs,
  expandedJobIds,
  onToggleExpand,
  onCollapse,
  onDeleteJob,
  onOpenOptions,
  canAddToYouTubeQueue,
  onAddToYouTubeQueue,
  registerCardRef,
  registerTriggerRef,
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
        <div
          style={{
            fontSize: "0.9375rem",
            fontWeight: 600,
            color: "#E3E3E3",
            marginBottom: 6,
          }}
        >
          No summaries yet
        </div>
        <div>
          Queue a YouTube video from the 3-dot or right-click menu to generate a
          local AI summary.
        </div>
      </div>
    );
  }

  const orderedJobs = sortQueueJobs(jobs);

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
      {orderedJobs.map((job) => (
        <QueueCard
          key={job.jobId}
          job={job}
          isExpanded={expandedJobIds.includes(job.jobId)}
          onToggleExpand={onToggleExpand}
          onCollapse={onCollapse}
          onDelete={onDeleteJob}
          onOpenOptions={onOpenOptions}
          canAddToYouTubeQueue={canAddToYouTubeQueue}
          onAddToYouTubeQueue={onAddToYouTubeQueue}
          cardRef={
            registerCardRef
              ? (el) => registerCardRef(job.jobId, el)
              : undefined
          }
          triggerRef={
            registerTriggerRef
              ? (el) => registerTriggerRef(job.jobId, el)
              : undefined
          }
        />
      ))}
    </div>
  );
}
