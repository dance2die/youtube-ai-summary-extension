import { createConsoleRoot, type ConsoleRoot } from "@textjs/react";
import type { AnalysisResult } from "../../shared/types";
import { M3Card } from "./M3Card";

let activeRoot: ConsoleRoot | null = null;

function estimateCardHeight(result: AnalysisResult): number {
  const titleLines = Math.max(1, Math.ceil(result.video.title.length / 66));
  const answerLines = Math.max(2, Math.ceil(result.directAnswer.length / 62));
  const momentLines =
    result.keyMoments.length > 0
      ? 2 + result.keyMoments.reduce((sum, m) => sum + Math.max(1, Math.ceil(m.text.length / 54)), 0)
      : 0;
  // Generous height so 6-10 chapter bullets & inner bordered boxes never compress
  return Math.min(70, 24 + titleLines + answerLines + momentLines);
}

/**
 * Mounts and renders the Material Design 3 Analysis Card into DevTools Console using Text.js (REQ-5.1).
 * Uses compact non-fullscreen dimensions (width: 76, transparent: true, focusHint: false)
 * so there is no wasted black box or bottom keyboard banner.
 */
export async function renderAnalysisToConsole(
  result: AnalysisResult,
): Promise<void> {
  if (activeRoot) {
    activeRoot.unmount();
    activeRoot = null;
  }

  activeRoot = await createConsoleRoot({
    width: 76,
    height: estimateCardHeight(result),
    responsive: false,
    transparent: true,
    focusHint: false,
    input: false,
  });

  activeRoot.render(<M3Card data={result} />);
}

export function formatPlainTextSummary(result: AnalysisResult): string {
  const moments = result.keyMoments
    .map((m) => `- [${m.timeLabel}] ${m.text}`)
    .join("\n");
  return [
    `${result.video.title}`,
    `${result.video.videoUrl}`,
    `[${result.topicTag}] [${result.verdict}] Bait: ${result.baitScore.toFixed(1)}/5`,
    ``,
    `Direct Answer: ${result.directAnswer}`,
    moments ? `\nKey Moments:\n${moments}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
