import type { IntentType, VerdictType } from "../shared/types";
import { configureOnnxRuntime, hasExtensionUrlResolver } from "./onnx-runtime";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let jevInstance: any = null;

export interface JevVerdictResult {
  verdict: VerdictType;
  verdictSource: "open-jev" | "fallback";
  fallbackReason?: string;
}

/**
 * Evaluates Title vs. Conclusion using open-jev (System-One typed decisions) (REQ-4.4).
 */
export async function scoreWithJev(
  title: string,
  directAnswer: string,
  intent: IntentType,
): Promise<JevVerdictResult> {
  try {
    if (hasExtensionUrlResolver()) {
      const { env } = await import("@huggingface/transformers");
      configureOnnxRuntime(env);
    }
    const { OpenJev, choice } = await import("open-jev");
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
    });

    const chosenVerdict = decisions?.verdict?.choice as VerdictType | undefined;
    if (chosenVerdict) {
      return {
        verdict: chosenVerdict,
        verdictSource: "open-jev",
      };
    }

    return {
      verdict: fallbackVerdict(title, intent),
      verdictSource: "fallback",
      fallbackReason: "open-jev fallback verdict used",
    };
  } catch (err) {
    console.warn("[YT-AI] open-jev fallback scoring:", err);
    return {
      verdict: fallbackVerdict(title, intent),
      verdictSource: "fallback",
      fallbackReason:
        err instanceof Error
          ? `open-jev fallback verdict used (${err.message})`
          : "open-jev fallback verdict used",
    };
  }
}

function fallbackVerdict(title: string, intent: IntentType): VerdictType {
  if (intent === "why") return "SPOILER";
  if (/반전|아니|과장|myth|not|false/i.test(title)) return "EXAGGERATED";
  if (intent === "answer") return "EXAGGERATED";
  return "CONFIRMED";
}
