import type { IntentType, VerdictType } from "../shared/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let jevInstance: any = null;

const BAIT_SCALE_TO_SCORE: Record<string, number> = {
  factual: 0.8,
  mild: 1.8,
  moderate: 2.8,
  exaggerated: 3.9,
  "extreme clickbait": 4.8,
};

/**
 * Evaluates Title vs. Conclusion using open-jev (System-One typed decisions) (REQ-4.4).
 */
export async function scoreWithJev(
  title: string,
  directAnswer: string,
  intent: IntentType,
): Promise<{ verdict: VerdictType; baitScore: number }> {
  try {
    const { OpenJev, choice, score } = await import("open-jev");
    if (!jevInstance) {
      jevInstance = await OpenJev.load({
        model: "kev-0.6b",
        dtype: "q4f16",
      });
    }

    const state = `Video Title: ${title}\nVideo Conclusion: ${directAnswer}`;
    const decisions = await jevInstance.decide(state, {
      verdict: choice("How does the actual video conclusion relate to the title claim?", [
        "CONFIRMED",
        "EXAGGERATED",
        "MYTH / CLICKBAIT",
        "SPOILER",
      ]),
      baitLevel: score("How clickbaity or sensationalized is the title?", [
        "factual",
        "mild",
        "moderate",
        "exaggerated",
        "extreme clickbait",
      ]),
    });

    const verdict = (decisions?.verdict?.choice as VerdictType) || fallbackVerdict(title, intent);
    const baitScore =
      BAIT_SCALE_TO_SCORE[decisions?.baitLevel?.choice as string] ??
      fallbackBaitScore(title, intent);

    return { verdict, baitScore };
  } catch (err) {
    console.warn("[YT-AI] open-jev fallback scoring:", err);
    return {
      verdict: fallbackVerdict(title, intent),
      baitScore: fallbackBaitScore(title, intent),
    };
  }
}

function fallbackVerdict(title: string, intent: IntentType): VerdictType {
  if (intent === "why") return "SPOILER";
  if (/반전|아니|과장|myth|not|false/i.test(title)) return "EXAGGERATED";
  if (intent === "answer") return "EXAGGERATED";
  return "CONFIRMED";
}

function fallbackBaitScore(title: string, intent: IntentType): number {
  let score = intent === "answer" ? 3.5 : intent === "why" ? 3.2 : 1.5;
  if (/[?!]{2,}|\.\.\./.test(title)) score += 0.7;
  if (/반전|충격|risks everything|need to see|threw it all away/i.test(title)) score += 0.6;
  return Math.min(5.0, Number(score.toFixed(1)));
}
