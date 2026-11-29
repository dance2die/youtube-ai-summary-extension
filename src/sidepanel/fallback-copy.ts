import type { AnalysisResult } from "../shared/types";

export type FallbackCategory = "Transcript" | "Local AI" | "Verdict" | "Note";

export interface FallbackReasonItem {
  category: FallbackCategory;
  message: string;
  rawReason: string;
}

export interface FallbackPresentation {
  headline: string;
  items: FallbackReasonItem[];
  showSettingsLink: boolean;
}

const SETTINGS_RELATED_REASONS = new Set([
  "Built-in AI disabled in settings",
  "Browser Prompt API unavailable",
  "Browser model download required",
  "Browser model downloading",
]);

function translateReason(
  rawReason: string,
  result: AnalysisResult,
): FallbackReasonItem {
  const hasChapters = result.keyMoments.length > 0;

  if (rawReason === "No captions available — metadata fallback used") {
    return {
      category: "Transcript",
      message: hasChapters
        ? "YouTube didn't return captions for this video, so this summary uses the creator's chapters instead."
        : "YouTube didn't return captions or chapters for this video, so this summary is based on the title only.",
      rawReason,
    };
  }

  if (rawReason === "Built-in AI disabled in settings") {
    return {
      category: "Local AI",
      message:
        "Browser Built-in AI is turned off in Settings, so key highlights were extracted locally instead.",
      rawReason,
    };
  }

  if (rawReason === "Browser Prompt API unavailable") {
    return {
      category: "Local AI",
      message:
        "Browser Built-in AI isn't available in this browser, so key highlights were extracted locally instead.",
      rawReason,
    };
  }

  if (rawReason === "Browser model download required") {
    return {
      category: "Local AI",
      message:
        "The browser's on-device AI model needs to be downloaded first, so key highlights were extracted locally instead.",
      rawReason,
    };
  }

  if (rawReason === "Browser model downloading") {
    return {
      category: "Local AI",
      message:
        "The browser's on-device AI model is still downloading, so key highlights were extracted locally instead.",
      rawReason,
    };
  }

  if (rawReason === "Browser Prompt API returned an empty response") {
    return {
      category: "Local AI",
      message:
        "Browser Built-in AI returned an empty response, so key highlights were extracted locally instead.",
      rawReason,
    };
  }

  const jevMatch = /^open-jev fallback verdict used(?:\s*\((.+)\))?$/i.exec(
    rawReason,
  );
  if (jevMatch) {
    const detail = jevMatch[1]?.trim();
    return {
      category: "Verdict",
      message: detail
        ? `The local verdict model failed (${detail}), so a simpler rule-based verdict was used.`
        : "The local verdict model didn't return a decision, so a simpler rule-based verdict was used.",
      rawReason,
    };
  }

  if (result.fallback.summarySource === "extractive") {
    return {
      category: "Local AI",
      message: `Browser Built-in AI ran into an error (${rawReason}), so key highlights were extracted locally instead.`,
      rawReason,
    };
  }

  return {
    category: "Note",
    message: rawReason,
    rawReason,
  };
}

export function describeFallback(result: AnalysisResult): FallbackPresentation {
  const rawReasons = result.fallback?.reasons ?? [];
  const items = rawReasons.map((reason) => translateReason(reason, result));

  const missingCaptions =
    result.transcriptSource === "metadata-fallback" ||
    rawReasons.includes("No captions available — metadata fallback used");

  let headline = "Fallback mode used";
  if (missingCaptions) {
    headline =
      result.keyMoments.length > 0
        ? "Summarized from video chapters (no captions)"
        : "Limited summary (no captions found)";
  } else if (result.fallback?.summarySource === "extractive") {
    headline = "Extractive highlights used";
  } else if (result.fallback?.verdictSource === "fallback") {
    headline = "Simplified verdict used";
  }

  const showSettingsLink = rawReasons.some((reason) =>
    SETTINGS_RELATED_REASONS.has(reason),
  );

  return {
    headline,
    items,
    showSettingsLink,
  };
}
