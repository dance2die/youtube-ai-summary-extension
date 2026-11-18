import { describe, expect, it } from "bun:test";
import type { AnalysisResult } from "../../../shared/types";
import { renderAnalysisToConsole } from "../render";
import { getLocalizedLabels } from "../theme";

const result: AnalysisResult = {
  video: {
    videoId: "keyboard-test",
    title: "Example video",
    channelName: "Example",
    durationText: "1:00",
    viewCountText: "",
    videoUrl: "https://www.youtube.com/watch?v=keyboard-test",
    isShorts: false,
  },
  intent: "summary",
  outputLang: "en",
  topicTag: "Example",
  verdict: "SPOILER",
  baitScore: 0,
  directAnswer: "Example summary.",
  keyMoments: [],
  usedBuiltInAI: false,
  transcriptSource: "youtube-captions",
};

function keyWasPrevented(target: Element, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("console card keyboard behavior", () => {
  it("does not steal focus or prevent page keys after rendering and rerendering", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    for (let i = 0; i < 2; i++) {
      await renderAnalysisToConsole(result);
      expect(document.activeElement === input).toBe(true);
      expect(document.querySelector("[data-textjs-input-sink]")).toBeNull();
      for (const key of ["a", " ", "ArrowDown", "Tab", "o", "q", "c", "1"]) {
        expect(keyWasPrevented(document.body, key)).toBe(false);
        expect(keyWasPrevented(input, key)).toBe(false);
      }
    }
    input.remove();
  });

  it("shows console commands instead of single-key shortcuts in both languages", () => {
    for (const language of ["en", "ko"] as const) {
      const labels = getLocalizedLabels(language);
      const guidance = `${labels.actions} ${labels.consoleTip}`;
      expect(guidance).not.toMatch(/\[(?:O|Q|C|1-3)\]/);
      for (const command of ["ytai.open()", "ytai.queue()", "ytai.jump(1)", "ytai.copy()"]) {
        expect(guidance).toContain(command);
      }
    }
  });
});
