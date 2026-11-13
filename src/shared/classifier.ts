import type { IntentType, OutputLang } from "./types";

const HANGUL_REGEX = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;

const QUESTION_BAIT_PATTERNS: RegExp[] = [
  /[?？]/,
  /[""''][^""'']+[?？][""'']/,
  /반전|진실|이유|충격|결국|알고\s*보니|실체|원인/,
  /\b(actually|truth\s+about|risks\s+everything|what\s+really|exposed|secret)\b/i,
];

const WHY_WATCH_PATTERNS: RegExp[] = [
  /\b(need\s+to\s+see|must\s+watch|before\s+you\s+buy|watch\s+this|why\s+you|you\s+need\s+to)\b/i,
  /꼭\s*보세요|봐야\s*하는\s*이유|필수\s*시청|놓치면\s*후회/,
];

/**
 * Detects output language from the video title.
 * REQ-2.1: Korean if Hangul is present; REQ-2.2: English default.
 */
export function detectOutputLang(title: string): OutputLang {
  return HANGUL_REGEX.test(title) ? "ko" : "en";
}

/**
 * Classifies video title & URL into one of three intents:
 * - "answer": Question or clickbait twist/reveal title (REQ-1.2)
 * - "why": Shorts or teaser "why watch" hook (REQ-1.3)
 * - "summary": Standard default (REQ-1.4)
 */
export function classifyVideoIntent(title: string, isShorts = false): IntentType {
  const normalized = title.trim();

  if (QUESTION_BAIT_PATTERNS.some((re) => re.test(normalized))) {
    return "answer";
  }

  if (isShorts || WHY_WATCH_PATTERNS.some((re) => re.test(normalized))) {
    return "why";
  }

  return "summary";
}

/**
 * Returns the exact context menu / 3-dot menu label for the classified intent.
 */
export function getMenuLabelForIntent(intent: IntentType): string {
  switch (intent) {
    case "answer":
      return "AI: Answer this";
    case "why":
      return "AI: Why watch?";
    case "summary":
      return "AI: Summary";
  }
}

export function classifyVideo(title: string, isShorts = false): {
  intent: IntentType;
  outputLang: OutputLang;
  menuLabel: string;
} {
  const intent = classifyVideoIntent(title, isShorts);
  const outputLang = detectOutputLang(title);
  return {
    intent,
    outputLang,
    menuLabel: getMenuLabelForIntent(intent),
  };
}
