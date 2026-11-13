import type { IntentType, OutputLang, VerdictType } from "../../shared/types";

export const M3_COLORS = {
  surfaceContainer: "#1E1F22",
  surfaceContainerHigh: "#282A2E",
  outlineVariant: "#444746",
  onSurface: "#E3E3E3",
  onSurfaceVariant: "#C4C7C5",
  primaryContainer: "#0842A0",
  onPrimaryContainer: "#D3E3FD",
  primary: "#A8C7FA",
  verdictConfirmed: "#6DD58C",
  verdictExaggerated: "#F2B8B5",
  verdictMyth: "#FF897D",
  verdictSpoiler: "#FDE293",
} as const;

export function getVerdictColor(verdict: VerdictType): string {
  switch (verdict) {
    case "CONFIRMED":
      return M3_COLORS.verdictConfirmed;
    case "EXAGGERATED":
      return M3_COLORS.verdictExaggerated;
    case "MYTH / CLICKBAIT":
      return M3_COLORS.verdictMyth;
    case "SPOILER":
      return M3_COLORS.verdictSpoiler;
  }
}

export function getIntentBadge(intent: IntentType): string {
  switch (intent) {
    case "answer":
      return "[? ANSWER]";
    case "why":
      return "[! WHY WATCH]";
    case "summary":
      return "[≡ SUMMARY]";
  }
}

export function getLocalizedLabels(lang: OutputLang) {
  if (lang === "ko") {
    return {
      headerTitle: "YouTube AI Insight",
      directAnswer: "한줄 결론 (Direct Answer)",
      keyMoments: "핵심 구간 (Aligned Timestamps)",
      telemetry: "클릭베이트 & 절약 시간",
      baitScore: "낚시성 지수 (0=정확, 5=어그로)",
      timeSaved: "절약 시간",
      actions: "[O] 영상 열기  [Q] +대기열  [1-3] 구간 이동  [C] 복사",
      consoleTip: "Tip: DevTools Console에서 `ytai.queue()` / `ytai.open()` 실행 가능",
    };
  }

  return {
    headerTitle: "YouTube AI Insight",
    directAnswer: "Direct Answer",
    keyMoments: "Key Moments (Aligned Timestamps)",
    telemetry: "Clickbait Check & Time Saved",
    baitScore: "Bait Level (0=Accurate, 5=Clickbait)",
    timeSaved: "Time Saved",
    actions: "[O] Open Video  [Q] +Add to Queue  [1-3] Jump  [C] Copy",
    consoleTip: "Tip: Type `ytai.queue()` or `ytai.open()` in DevTools Console.",
  };
}
