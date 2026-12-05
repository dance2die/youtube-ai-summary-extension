import { useEffect, useState } from "react";
import type {
  AnalysisResult,
  JobStage,
  QueueJob,
  VerdictType,
  VideoMetadata,
} from "../shared/types";
import { getThumbnailUrl } from "../shared/youtube-url";

export function sortQueueJobs(jobs: QueueJob[]): QueueJob[] {
  return [...jobs].sort(
    (a, b) => a.enqueuedAt - b.enqueuedAt || a.jobId.localeCompare(b.jobId),
  );
}

export function isReadyJob(job: QueueJob): boolean {
  return job.stage === "ready" && Boolean(job.result);
}

export function getAutoExpandCandidates(
  jobs: QueueJob[],
  deletedJobId: string,
): string[] {
  const ordered = sortQueueJobs(jobs);
  const idx = ordered.findIndex((job) => job.jobId === deletedJobId);
  if (idx === -1) return [];

  const candidates: string[] = [];
  for (let i = idx + 1; i < ordered.length; i += 1) {
    const job = ordered[i];
    if (job) candidates.push(job.jobId);
  }
  for (let i = idx - 1; i >= 0; i -= 1) {
    const job = ordered[i];
    if (job) candidates.push(job.jobId);
  }
  return candidates;
}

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

export function FailedBadge({ title }: { title?: string }) {
  return (
    <span
      data-testid="failed-badge"
      title={title}
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: "0.6875rem",
        fontWeight: 600,
        letterSpacing: "0.02em",
        backgroundColor: "#3D1B1A",
        color: "#F2B8B5",
      }}
    >
      Failed
    </span>
  );
}

export function VideoThumbnail({
  videoId,
  title,
  width,
  height,
  aspectRatio,
}: {
  videoId: string;
  title: string;
  width: number | string;
  height?: number | string;
  aspectRatio?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [videoId]);

  const resolvedHeight = aspectRatio ? (height ?? "auto") : height;

  if (imgError) {
    return (
      <div
        data-testid="thumbnail-placeholder"
        aria-label={title}
        style={{
          width,
          height: resolvedHeight,
          ...(aspectRatio ? { aspectRatio } : {}),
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
        height: resolvedHeight,
        ...(aspectRatio ? { aspectRatio } : {}),
        borderRadius: 8,
        objectFit: "cover",
        display: "block",
        backgroundColor: "#282A2E",
        flexShrink: 0,
      }}
    />
  );
}

export function ChevronIcon({
  expanded = false,
  size = 15,
}: {
  expanded?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={expanded ? "ytai-chevron ytai-chevron--expanded" : "ytai-chevron"}
      style={{ display: "block", flexShrink: 0 }}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function TrashIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

export function HourglassIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <path d="M5 22h14" />
      <path d="M5 2h14" />
      <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
      <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
    </svg>
  );
}

export function SettingsIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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
  );
}
