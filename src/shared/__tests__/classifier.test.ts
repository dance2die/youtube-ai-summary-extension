import { describe, expect, it } from "bun:test";
import {
  classifyVideo,
  classifyVideoIntent,
  detectOutputLang,
  getMenuLabelForIntent,
} from "../classifier";

describe("Title Intent & Language Classifier (REQ-1 & REQ-2)", () => {
  it("classifies Korean baity question title as 'AI: Answer this' in Korean", () => {
    const title = `"제로콜라가 치매 부른다?"… 연구 결과에 숨겨진 '반전' / KNN`;
    const result = classifyVideo(title, false);

    expect(result.intent).toBe("answer");
    expect(result.outputLang).toBe("ko");
    expect(result.menuLabel).toBe("AI: Answer this");
  });

  it("classifies English question title as 'AI: Answer this' in English", () => {
    const title = "HOPEIUM?!: Can Regular People Actually Beat Big Money? | 26FA Office Hours 12";
    const result = classifyVideo(title, false);

    expect(result.intent).toBe("answer");
    expect(result.outputLang).toBe("en");
    expect(result.menuLabel).toBe("AI: Answer this");
  });

  it("classifies 'Fox Host RISKS EVERYTHING on air... TO SHOW THE REAL NUMBERS!' as 'AI: Answer this'", () => {
    const title = "Fox Host RISKS EVERYTHING on air... TO SHOW THE REAL NUMBERS!";
    expect(classifyVideoIntent(title, false)).toBe("answer");
    expect(detectOutputLang(title)).toBe("en");
  });

  it("classifies standard English non-question title as 'AI: Summary' in English", () => {
    const title = "Most important CEO on Earth just threw it all away..";
    const result = classifyVideo(title, false);

    expect(result.intent).toBe("summary");
    expect(result.outputLang).toBe("en");
    expect(result.menuLabel).toBe("AI: Summary");
  });

  it("classifies standard Korean non-question title as 'AI: Summary' in Korean", () => {
    const title = "[자막뉴스] '이건 링컨이 와도 불가능' 미시시피 최초 흑인 상원... '트럼프가 해냈다'";
    const result = classifyVideo(title, false);

    expect(result.intent).toBe("summary");
    expect(result.outputLang).toBe("ko");
    expect(result.menuLabel).toBe("AI: Summary");
  });

  it("classifies teaser Short 'Tobacco Vanille fans, you need to see this...' as 'AI: Why watch?'", () => {
    const title = "Tobacco Vanille fans, you need to see this...";
    const result = classifyVideo(title, true);

    expect(result.intent).toBe("why");
    expect(result.outputLang).toBe("en");
    expect(result.menuLabel).toBe("AI: Why watch?");
  });

  it("classifies any Short without a question as 'AI: Why watch?'", () => {
    const title = "New fragrance unboxing";
    expect(getMenuLabelForIntent(classifyVideoIntent(title, true))).toBe("AI: Why watch?");
  });
});
