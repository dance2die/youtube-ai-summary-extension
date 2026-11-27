import type { IntentType, OutputLang } from "../shared/types";

export type BuiltInAIStatus = "available" | "downloadable" | "downloading" | "unavailable";

interface LanguageModelSession {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void;
}

/**
 * Checks W3C Prompt API availability across both Chrome (Gemini Nano) & Edge (Phi-4-mini) (REQ-4.3, REQ-6.2).
 */
export async function checkBuiltInAIAvailability(): Promise<BuiltInAIStatus> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = globalThis as any;
    if ("LanguageModel" in g && typeof g.LanguageModel?.availability === "function") {
      const status = await g.LanguageModel.availability();
      if (status === "available" || status === "readily") return "available";
      if (status === "downloadable" || status === "after-download") return "downloadable";
      if (status === "downloading") return "downloading";
      return "unavailable";
    }

    if (g.ai?.languageModel?.capabilities) {
      const caps = await g.ai.languageModel.capabilities();
      if (caps?.available === "readily") return "available";
      if (caps?.available === "after-download") return "downloadable";
      return "unavailable";
    }
  } catch {
    return "unavailable";
  }
  return "unavailable";
}

export interface BuiltInAISynthesisResult {
  text: string | null;
  reason?: string;
}

/**
 * Synthesizes a concise 1-2 sentence Direct Answer using Chrome/Edge Built-in AI (REQ-4.3).
 */
export async function synthesizeWithBuiltInAI(params: {
  title: string;
  transcriptSnippet: string;
  intent: IntentType;
  outputLang: OutputLang;
}): Promise<BuiltInAISynthesisResult> {
  const status = await checkBuiltInAIAvailability();
  if (status === "unavailable") {
    return { text: null, reason: "Browser Prompt API unavailable" };
  }
  if (status === "downloadable") {
    return { text: null, reason: "Browser model download required" };
  }
  if (status === "downloading") {
    return { text: null, reason: "Browser model downloading" };
  }

  let session: LanguageModelSession | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = globalThis as any;
    const systemPrompt =
      params.outputLang === "ko"
        ? "당신은 유튜브 영상 핵심 요약가입니다. 과장 없이 1~2문장의 한국어로 직접적인 결론만 답하세요."
        : "You are a concise YouTube analyst. Answer directly in 1-2 crisp English sentences with zero fluff.";

    if ("LanguageModel" in g && typeof g.LanguageModel?.create === "function") {
      session = await g.LanguageModel.create({
        initialPrompts: [{ role: "system", content: systemPrompt }],
      });
    } else if (g.ai?.languageModel?.create) {
      session = await g.ai.languageModel.create({ systemPrompt });
    }

    if (!session) {
      return { text: null, reason: "Browser Prompt API unavailable" };
    }

    const taskInstruction =
      params.intent === "answer"
        ? params.outputLang === "ko"
          ? "제목의 질문이나 낚시성 주장에 대한 영상 속 실제 결론을 1~2문장으로 답하세요."
          : "Directly answer the question or clickbait claim in the title in 1-2 sentences."
        : params.intent === "why"
          ? params.outputLang === "ko"
            ? "시청자가 왜 이 영상을 봐야 하는지(핵심 스포일러) 1~2문장으로 요약하세요."
            : "Spoil the exact reveal or reason why the creator says you need to watch this in 1-2 sentences."
          : params.outputLang === "ko"
            ? "영상의 핵심 내용을 1~2문장으로 요약하세요."
            : "Summarize the core takeaway of the video in 1-2 sentences.";

    const prompt = `${taskInstruction}\n\nTitle: ${params.title}\nTranscript Excerpt:\n${params.transcriptSnippet.slice(0, 2200)}`;
    const response = await session.prompt(prompt);
    const trimmed = response.trim();
    if (!trimmed) {
      return { text: null, reason: "Browser Prompt API returned an empty response" };
    }
    return { text: trimmed };
  } catch (err) {
    console.warn("[YT-AI] Built-in AI synthesis failed, using extractive fallback:", err);
    return {
      text: null,
      reason: err instanceof Error ? err.message : String(err),
    };
  } finally {
    session?.destroy?.();
  }
}
