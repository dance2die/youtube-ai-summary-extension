import { createConsoleRoot, type ConsoleRoot } from "@textjs/react";
import type { AnalysisResult } from "../../shared/types";
import { M3Card } from "./M3Card";

let activeRoot: ConsoleRoot | null = null;

export type CardActionHandler = (
  action: "open" | "queue" | "jump" | "copy",
  index?: number,
) => void;

/**
 * Mounts and renders the Material Design 3 Analysis Card into DevTools Console using Text.js (REQ-5.1).
 */
export async function renderAnalysisToConsole(
  result: AnalysisResult,
  onAction: CardActionHandler,
): Promise<void> {
  if (!activeRoot) {
    activeRoot = await createConsoleRoot();
  }
  activeRoot.render(<M3Card data={result} onAction={onAction} />);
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
