import { Box, Text, useInput } from "@textjs/react";
import type { AnalysisResult } from "../../shared/types";
import {
  getIntentBadge,
  getLocalizedLabels,
  getVerdictColor,
  M3_COLORS,
} from "./theme";

export interface M3CardProps {
  data: AnalysisResult;
  onAction: (action: "open" | "queue" | "jump" | "copy", index?: number) => void;
}

function renderBaitMeter(score: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(score)));
  const empty = 5 - filled;
  return `${"█".repeat(filled)}${"░".repeat(empty)} ${score.toFixed(1)}/5`;
}

export function M3Card({ data, onAction }: M3CardProps) {
  const labels = getLocalizedLabels(data.outputLang);
  const intentChip = getIntentBadge(data.intent);
  const langChip = `[${data.outputLang.toUpperCase()}]`;
  const verdictColor = getVerdictColor(data.verdict);

  useInput((e) => {
    const k = e.key?.toLowerCase();
    if (k === "o") onAction("open");
    else if (k === "q") onAction("queue");
    else if (k === "c") onAction("copy");
    else if (k === "1") onAction("jump", 1);
    else if (k === "2") onAction("jump", 2);
    else if (k === "3") onAction("jump", 3);
  });

  const metaLine = [
    data.video.channelName,
    data.video.durationText,
    data.video.viewCountText,
    data.video.videoUrl,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <Box
      width={76}
      flexDirection="column"
      borderStyle="rounded"
      borderColor={M3_COLORS.primary}
      backgroundColor={M3_COLORS.surfaceContainer}
      paddingX={1}
      paddingY={1}
      gap={1}
    >
      {/* Header Row with M3 Tonal Chips */}
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold color={M3_COLORS.primary}>
          ✦ {labels.headerTitle}
        </Text>
        <Box flexDirection="row" gap={1}>
          <Box backgroundColor={M3_COLORS.primaryContainer}>
            <Text color={M3_COLORS.onPrimaryContainer}>
              {` [${data.topicTag}] `}
            </Text>
          </Box>
          <Text bold color={M3_COLORS.primary}>
            {intentChip}
          </Text>
          <Text bold color={M3_COLORS.onSurfaceVariant}>
            {langChip}
          </Text>
        </Box>
      </Box>

      {/* Video Headline + Clickable URL */}
      <Box flexDirection="column">
        <Text bold color={M3_COLORS.onSurface}>
          {data.video.title}
        </Text>
        <Text color={M3_COLORS.onSurfaceVariant}>{metaLine}</Text>
      </Box>

      {/* Elevated M3 Surface Container High: Direct Answer & Verdict */}
      <Box
        flexDirection="column"
        borderStyle="rounded"
        borderColor={verdictColor}
        backgroundColor={M3_COLORS.surfaceContainerHigh}
        paddingX={1}
      >
        <Box flexDirection="row" justifyContent="space-between">
          <Text bold color={M3_COLORS.primary}>
            {labels.directAnswer}
          </Text>
          <Text bold color={verdictColor}>
            {`[${data.verdict}]`}
          </Text>
        </Box>
        <Text color={M3_COLORS.onSurface}>{data.directAnswer}</Text>
      </Box>

      {/* Aligned Key Moments */}
      {data.keyMoments.length > 0 && (
        <Box flexDirection="column">
          <Text bold color={M3_COLORS.onSurfaceVariant}>
            {labels.keyMoments}
          </Text>
          {data.keyMoments.map((m, idx) => (
            <Box key={`${m.seconds}-${idx}`} flexDirection="row" gap={1}>
              <Text bold color={M3_COLORS.primary}>
                {`• [${m.timeLabel}]`}
              </Text>
              <Text color={M3_COLORS.onSurface}>{m.text}</Text>
            </Box>
          ))}
        </Box>
      )}

      {/* JEV & Gist Telemetry Container */}
      <Box
        flexDirection="column"
        borderStyle="single"
        borderColor={M3_COLORS.outlineVariant}
        backgroundColor={M3_COLORS.surfaceContainerHigh}
        paddingX={1}
      >
        <Text bold color={M3_COLORS.onSurfaceVariant}>
          {labels.telemetry}
        </Text>
        <Text color={M3_COLORS.onSurface}>
          {`${labels.baitScore}: ${renderBaitMeter(data.baitScore)}  •  ${labels.timeSaved}: ${data.video.durationText || "Shorts"}`}
        </Text>
      </Box>

      {/* Interactive Action Bar */}
      <Box flexDirection="column">
        <Text bold color={M3_COLORS.primary}>
          {labels.actions}
        </Text>
        <Text color={M3_COLORS.onSurfaceVariant}>{labels.consoleTip}</Text>
      </Box>
    </Box>
  );
}
