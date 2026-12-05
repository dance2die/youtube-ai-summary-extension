import { useEffect, useRef, useState } from "react";
import type { AddToYouTubeQueueResponse, QueueJob } from "../shared/types";
import { describeFallback } from "./fallback-copy";
import {
  ChevronIcon,
  FailedBadge,
  getDisplayTitle,
  getStageLabel,
  hasFallback,
  isPendingStage,
  isReadyJob,
  TrashIcon,
  VerdictBadge,
  VideoThumbnail,
} from "./queue-primitives";

type QueueActionState = "idle" | "adding" | "added" | "error";
type QueueErrorSource = "top" | "footer" | null;

export interface QueueCardProps {
  job: QueueJob;
  isExpanded: boolean;
  onToggleExpand: (jobId: string) => void;
  onCollapse: (jobId: string) => void;
  onDelete: (jobId: string) => void;
  onOpenOptions: () => void;
  canAddToYouTubeQueue: boolean;
  onAddToYouTubeQueue: (videoId: string) => Promise<AddToYouTubeQueueResponse>;
  cardRef?: (el: HTMLDivElement | null) => void;
  triggerRef?: (el: HTMLButtonElement | null) => void;
}

export function QueueCard({
  job,
  isExpanded,
  onToggleExpand,
  onCollapse,
  onDelete,
  onOpenOptions,
  canAddToYouTubeQueue,
  onAddToYouTubeQueue,
  cardRef,
  triggerRef,
}: QueueCardProps) {
  const [queueActionState, setQueueActionState] =
    useState<QueueActionState>("idle");
  const [queueActionError, setQueueActionError] = useState<string | null>(null);
  const [queueErrorSource, setQueueErrorSource] =
    useState<QueueErrorSource>(null);
  const [isBodyMounted, setIsBodyMounted] = useState(isExpanded);
  const mountedRef = useRef(true);
  const actionSeqRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (isExpanded && !isBodyMounted) {
    setIsBodyMounted(true);
  }

  const clearCollapseTimer = () => {
    if (collapseTimerRef.current !== null) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  };

  useEffect(() => {
    clearCollapseTimer();
    if (isExpanded) {
      setIsBodyMounted(true);
      return;
    }
    if (!isBodyMounted) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      setIsBodyMounted(false);
      return;
    }

    collapseTimerRef.current = setTimeout(() => {
      collapseTimerRef.current = null;
      setIsBodyMounted(false);
    }, 220);

    return clearCollapseTimer;
  }, [isExpanded, isBodyMounted]);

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
    setQueueErrorSource(null);
  }, [job.jobId]);

  useEffect(() => {
    if (!isExpanded) {
      setQueueErrorSource(null);
    }
  }, [isExpanded]);

  const handleAddToQueue = async (source: "top" | "footer") => {
    if (!canAddToYouTubeQueue || queueActionState === "adding") return;
    clearResetTimer();
    const seq = ++actionSeqRef.current;
    setQueueActionState("adding");
    setQueueActionError(null);
    setQueueErrorSource(null);

    try {
      const response = await onAddToYouTubeQueue(job.video.videoId);
      if (!mountedRef.current || seq !== actionSeqRef.current) return;

      if (response.ok) {
        setQueueActionState("added");
        setQueueErrorSource(null);
        resetTimerRef.current = setTimeout(() => {
          resetTimerRef.current = null;
          if (!mountedRef.current || seq !== actionSeqRef.current) return;
          setQueueActionState("idle");
          setQueueErrorSource(null);
        }, 2000);
      } else {
        setQueueActionState("error");
        setQueueActionError(
          response.error || "Could not add video to YouTube queue.",
        );
        setQueueErrorSource(source);
      }
    } catch {
      if (!mountedRef.current || seq !== actionSeqRef.current) return;
      setQueueActionState("error");
      setQueueActionError("Could not add video to YouTube queue.");
      setQueueErrorSource(source);
    }
  };

  const title = getDisplayTitle(job.video);

  if (isPendingStage(job.stage)) {
    return (
      <div
        ref={cardRef}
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
          title={title}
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
              {title}
            </div>

            <button
              type="button"
              className="ytai-delete-btn"
              data-testid={`delete-job-${job.jobId}`}
              aria-label={`Delete ${title}`}
              title="Delete"
              onClick={() => onDelete(job.jobId)}
              style={{
                background: "transparent",
                border: "none",
                color: "#C4C7C5",
                cursor: "pointer",
                padding: 4,
                borderRadius: 6,
                flexShrink: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TrashIcon size={14} />
            </button>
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

  const isReady = isReadyJob(job);
  const result = job.result;
  const showFallbackBadge = isReady && hasFallback(result);
  const fallbackPresentation =
    showFallbackBadge && result ? describeFallback(result) : null;
  const failureMessage = job.error || "Analysis failed";

  const triggerId = `ytai-trigger-${job.jobId}`;
  const panelId = `ytai-panel-${job.jobId}`;

  const renderStatusBadges = () =>
    isReady && result ? (
      <>
        <VerdictBadge verdict={result.verdict} />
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
      </>
    ) : (
      <FailedBadge title={failureMessage} />
    );

  const isQueueButtonDisabled =
    !canAddToYouTubeQueue || queueActionState === "adding";
  const queueButtonLabel =
    queueActionState === "adding"
      ? "Adding…"
      : queueActionState === "added"
        ? "Added ✓"
        : "Add to queue";
  const footerQueueButtonLabel =
    queueActionState === "adding"
      ? "Adding…"
      : queueActionState === "added"
        ? "Added ✓"
        : "Queue";

  return (
    <div
      ref={cardRef}
      data-testid={`job-item-${job.jobId}`}
      data-expanded={isExpanded ? "true" : "false"}
      className={isExpanded ? "ytai-card ytai-card--expanded" : "ytai-card ytai-card--ready"}
      onKeyDown={(e) => {
        if (isExpanded && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCollapse(job.jobId);
        }
      }}
      style={{
        position: "relative",
        backgroundColor: "#1E1F22",
        border: "1px solid #444746",
        borderRadius: 12,
        padding: 10,
      }}
    >
      {!isExpanded ? (
        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <VideoThumbnail
            videoId={job.video.videoId}
            title={title}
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
              <button
                ref={triggerRef}
                type="button"
                id={triggerId}
                className="ytai-card-trigger"
                aria-expanded={false}
                aria-controls={panelId}
                onClick={() => onToggleExpand(job.jobId)}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  margin: 0,
                  textAlign: "left",
                  cursor: "pointer",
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
                {title}
              </button>

              <button
                type="button"
                className="ytai-delete-btn"
                data-testid={`delete-job-${job.jobId}`}
                aria-label={`Delete ${title}`}
                title="Delete"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(job.jobId);
                }}
                style={{
                  position: "relative",
                  zIndex: 2,
                  background: "transparent",
                  border: "none",
                  color: "#C4C7C5",
                  cursor: "pointer",
                  padding: 4,
                  borderRadius: 6,
                  flexShrink: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <TrashIcon size={14} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                marginTop: 6,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {renderStatusBadges()}
              </div>

              <span style={{ color: "#C4C7C5", display: "inline-flex" }}>
                <ChevronIcon expanded={false} size={15} />
              </span>
            </div>
          </div>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          id={triggerId}
          className="ytai-expanded-top-bar"
          data-testid="expanded-top-bar"
          aria-expanded={true}
          aria-controls={panelId}
          aria-label={`Collapse ${title}`}
          title="Collapse"
          onClick={() => onCollapse(job.jobId)}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 10,
            padding: "4px 6px",
            marginLeft: -6,
            marginRight: -6,
            boxSizing: "content-box",
            background: "transparent",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <span
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
            }}
          >
            {renderStatusBadges()}
          </span>

          <span
            className="ytai-icon-btn ytai-top-collapse-btn"
            data-testid={`collapse-job-${job.jobId}`}
            aria-hidden="true"
            style={{
              background: "#282A2E",
              border: "1px solid #444746",
              borderRadius: 8,
              color: "#E3E3E3",
              padding: "4px 6px",
              flexShrink: 0,
            }}
          >
            <ChevronIcon expanded={true} size={15} />
          </span>
        </button>
      )}

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        aria-hidden={!isExpanded}
        inert={!isExpanded}
        className="ytai-accordion-body"
        data-expanded={isExpanded ? "true" : "false"}
        onTransitionEnd={(e) => {
          if (
            !isExpanded &&
            e.target === e.currentTarget &&
            e.propertyName === "grid-template-rows"
          ) {
            clearCollapseTimer();
            setIsBodyMounted(false);
          }
        }}
      >
        <div className="ytai-accordion-body-inner">
          {isBodyMounted && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <VideoThumbnail
                videoId={job.video.videoId}
                title={title}
                width="100%"
                aspectRatio="16 / 9"
              />

              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "0.9375rem",
                    fontWeight: 600,
                    lineHeight: 1.4,
                    color: "#E3E3E3",
                  }}
                >
                  {title}
                </h2>

                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "flex-end",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 8,
                  }}
                >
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
                      className="ytai-btn"
                      data-testid="add-to-youtube-queue-button"
                      disabled={isQueueButtonDisabled}
                      aria-busy={queueActionState === "adding"}
                      title={
                        canAddToYouTubeQueue
                          ? "Add to YouTube watch queue"
                          : "Switch to a YouTube tab to add to queue"
                      }
                      onClick={() => {
                        void handleAddToQueue("top");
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
                        cursor: isQueueButtonDisabled
                          ? "not-allowed"
                          : "pointer",
                      }}
                    >
                      {queueButtonLabel}
                    </button>

                    <a
                      className="ytai-link"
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

                {queueActionState === "error" &&
                  queueActionError &&
                  queueErrorSource === "top" && (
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

              {isReady && result ? (
                <>
                  {fallbackPresentation && (
                    <div
                      data-testid="fallback-banner"
                      style={{
                        backgroundColor: "#2C240E",
                        border: "1px solid #5C4B16",
                        borderRadius: 10,
                        padding: "10px 12px",
                        fontSize: "0.75rem",
                        lineHeight: 1.45,
                        color: "#FDE293",
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>
                        {fallbackPresentation.headline}
                      </div>
                      {fallbackPresentation.items.length > 0 ? (
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 16,
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          {fallbackPresentation.items.map((item, index) => (
                            <li key={`${item.rawReason}-${index}`}>
                              <strong style={{ color: "#FEF0C7" }}>
                                {item.category}:
                              </strong>{" "}
                              {item.message}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div>
                          Local extractive highlights were used instead of
                          generated AI prose.
                        </div>
                      )}
                      {fallbackPresentation.showSettingsLink && (
                        <div style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="ytai-link"
                            data-testid="fallback-open-settings"
                            onClick={onOpenOptions}
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: 0,
                              color: "#FEF0C7",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              textDecoration: "underline",
                            }}
                          >
                            Open Settings →
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <section
                    style={{
                      backgroundColor: "#131314",
                      border: "1px solid #444746",
                      borderRadius: 10,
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

                  {result.keyMoments.length > 0 && (
                    <section
                      style={{
                        backgroundColor: "#131314",
                        border: "1px solid #444746",
                        borderRadius: 10,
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
                                fontFamily:
                                  "ui-monospace, SFMono-Regular, Menlo, monospace",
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
                </>
              ) : (
                <div
                  data-testid="failure-message"
                  style={{
                    backgroundColor: "#2C1515",
                    border: "1px solid #6E2C2A",
                    borderRadius: 10,
                    padding: "10px 12px",
                    fontSize: "0.75rem",
                    lineHeight: 1.45,
                    color: "#F2B8B5",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.6875rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: "#F2B8B5",
                      marginBottom: 4,
                    }}
                  >
                    Analysis failed
                  </div>
                  <div>{failureMessage}</div>
                </div>
              )}

              <div
                data-testid="expanded-footer"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr auto",
                  gap: 8,
                  paddingTop: 2,
                }}
              >
                <button
                  type="button"
                  className="ytai-btn ytai-collapse-btn"
                  data-testid={`footer-collapse-job-${job.jobId}`}
                  onClick={() => onCollapse(job.jobId)}
                  style={{
                    background: "#282A2E",
                    color: "#E3E3E3",
                    border: "1px solid #444746",
                    borderRadius: 8,
                    padding: "7px 10px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    minWidth: 0,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <ChevronIcon expanded={true} size={14} />
                  <span>Collapse</span>
                </button>

                <button
                  type="button"
                  className="ytai-btn"
                  data-testid="footer-add-to-youtube-queue-button"
                  disabled={isQueueButtonDisabled}
                  aria-busy={queueActionState === "adding"}
                  title={
                    canAddToYouTubeQueue
                      ? "Add to YouTube watch queue"
                      : "Switch to a YouTube tab to add to queue"
                  }
                  onClick={() => {
                    void handleAddToQueue("footer");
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
                    padding: "7px 10px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    minWidth: 0,
                    opacity: isQueueButtonDisabled ? 0.5 : 1,
                    cursor: isQueueButtonDisabled ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {footerQueueButtonLabel}
                </button>

                <button
                  type="button"
                  className="ytai-remove-btn"
                  data-testid={`delete-job-${job.jobId}`}
                  aria-label={`Remove ${title}`}
                  title="Remove"
                  disabled={queueActionState === "adding"}
                  onClick={() => onDelete(job.jobId)}
                  style={{
                    background: "#3D1B1A",
                    color: "#F2B8B5",
                    border: "1px solid #6E2C2A",
                    borderRadius: 8,
                    padding: "7px 9px",
                    minWidth: 34,
                    minHeight: 34,
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    cursor:
                      queueActionState === "adding" ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <TrashIcon size={14} />
                </button>
              </div>

              {queueActionState === "error" &&
                queueActionError &&
                queueErrorSource === "footer" && (
                  <div
                    role="alert"
                    data-testid="add-to-queue-error"
                    style={{
                      fontSize: "0.75rem",
                      color: "#F28B82",
                      lineHeight: 1.4,
                    }}
                  >
                    {queueActionError}
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
