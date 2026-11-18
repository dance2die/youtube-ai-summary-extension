import { describe, expect, it } from "bun:test";
import { INSIGHT_FIXTURES } from "./insight-fixtures";
import type { SyntheticInsightFixture } from "./insight-fixtures";

const syntheticFixtures = INSIGHT_FIXTURES.filter(
  (fixture): fixture is SyntheticInsightFixture => fixture.kind === "synthetic",
);
const referenceFixtures = INSIGHT_FIXTURES.filter(
  (fixture) => fixture.kind === "user-supplied-video-reference",
);

describe("insight fixture inventory", () => {
  it("includes the required synthetic scenarios and supplied video references", () => {
    expect(syntheticFixtures.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        "synthetic-late-answer-en",
        "synthetic-unanswered-question-en",
        "synthetic-chaptered-non-list-ko",
        "synthetic-reaction-ko",
      ]),
    );
    expect(referenceFixtures.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["real-reaction-reference", "real-recommendation-reference"]),
    );
  });

  it("labels recommendation evidence and excludes comparison-only and sponsor-only mentions", () => {
    const fixture = syntheticFixtures.find(
      ({ id }) => id === "synthetic-recommendation-list-en",
    );

    expect(fixture).toBeDefined();
    expect(fixture).toMatchObject({
      partition: "development",
      language: "en",
    });
    expect(fixture?.source.description).toContain("Author-created synthetic");
    expect(fixture?.expected).toMatchObject({
      provenance: "synthetic-test-oracle",
      primaryFormat: "recommendation-list",
      outcome: "recommendations-supported",
      relevantCaptionIds: ["recommendation-first", "recommendation-second"],
      excludedCaptionIds: ["comparison-only", "sponsor-only"],
    });
    expect(fixture?.input.captionSegments.map(({ id }) => id)).toEqual([
      "recommendation-first",
      "comparison-only",
      "sponsor-only",
      "recommendation-second",
    ]);
    expect(fixture?.input.captionSegments.map(({ startSeconds }) => startSeconds)).toEqual([
      38,
      76,
      110,
      151,
    ]);
  });

  it("keeps synthetic development and holdout examples in both languages", () => {
    for (const partition of ["development", "holdout"] as const) {
      const synthetic = syntheticFixtures.filter((fixture) => fixture.partition === partition);
      expect(new Set(synthetic.map(({ language }) => language))).toEqual(new Set(["en", "ko"]));
    }
  });

  it("keeps identifiers, segment references, and synthetic source times internally consistent", () => {
    expect(new Set(INSIGHT_FIXTURES.map(({ id }) => id)).size).toBe(INSIGHT_FIXTURES.length);

    for (const fixture of syntheticFixtures) {
      expect(fixture.source.observedFacts).toEqual([]);
      expect(fixture.expected.provenance).toBe("synthetic-test-oracle");
      expect(fixture.source.description).toContain("synthetic");

      const captionIds = fixture.input.captionSegments.map(({ id }) => id);
      const chapterIds = fixture.input.chapterHints.map(({ id }) => id);
      expect(new Set(captionIds).size).toBe(captionIds.length);
      expect(new Set(chapterIds).size).toBe(chapterIds.length);

      for (const segment of fixture.input.captionSegments) {
        expect(Number.isFinite(segment.startSeconds)).toBe(true);
        expect(Number.isFinite(segment.endSeconds)).toBe(true);
        expect(segment.startSeconds).toBeGreaterThanOrEqual(0);
        expect(segment.endSeconds).toBeGreaterThan(segment.startSeconds);
        expect(segment.text.length).toBeGreaterThan(0);
      }
      for (const chapter of fixture.input.chapterHints) {
        expect(Number.isFinite(chapter.startSeconds)).toBe(true);
        expect(chapter.startSeconds).toBeGreaterThanOrEqual(0);
        expect(chapter.title.length).toBeGreaterThan(0);
      }
      expect(fixture.expected.relevantCaptionIds.every((id) => captionIds.includes(id))).toBe(true);
      expect(fixture.expected.relevantChapterIds.every((id) => chapterIds.includes(id))).toBe(true);
    }
  });

  it("keeps holdout inputs distinct from development inputs", () => {
    const development = syntheticFixtures.filter((fixture) => fixture.partition === "development");
    const holdout = syntheticFixtures.filter((fixture) => fixture.partition === "holdout");
    const developmentIds = new Set(development.map(({ id }) => id));
    const developmentInputs = new Set(development.map(({ input }) => JSON.stringify(input)));

    expect(holdout.length).toBeGreaterThan(0);
    expect(holdout.every(({ id }) => !developmentIds.has(id))).toBe(true);
    expect(holdout.every(({ input }) => !developmentInputs.has(JSON.stringify(input)))).toBe(true);
    expect(referenceFixtures.every(({ partition }) => partition === "development")).toBe(true);
  });

  it("keeps supplied videos metadata-only and their expected values explicitly provisional", () => {
    expect(referenceFixtures.map(({ source }) => source.videoId).sort()).toEqual(
      ["W8P89OgtwIs", "ukh1kxgfpmU"].sort(),
    );
    expect(referenceFixtures.map(({ source }) => source.url).sort()).toEqual(
      [
        "https://www.youtube.com/watch?v=W8P89OgtwIs",
        "https://www.youtube.com/watch?v=ukh1kxgfpmU&pp=ugUEEgJrbw%3D%3D",
      ].sort(),
    );

    for (const fixture of referenceFixtures) {
      expect(fixture.source.suppliedFrom).toContain("requirements.md");
      expect(fixture.source.verificationStatus).toBe("availability-metadata-verified");
      expect(fixture.source.observedFacts).toEqual([]);
      expect(fixture.source.titleStatus).toBe("available-content-omitted");
      expect(fixture.input.title).toBeNull();
      expect(fixture.input.captionSegments).toEqual([]);
      expect(fixture.input.chapterHints).toEqual([]);
      expect(fixture.expected.evidenceStatus).toBe("provisional-unverified");
      expect(fixture.evaluationStatus).toBe("not-tested");
    }

    expect(referenceFixtures.map(({ source }) => source.probe).sort((a, b) => a.durationSeconds - b.durationSeconds)).toEqual([
      {
        durationSeconds: 835,
        captions: { language: "ko", trackType: "auto", timedSegmentCount: 321 },
        timestampCoverage: [
          { hint: "00:00", segmentsWithin30Seconds: 12 },
          { hint: "00:45", segmentsWithin30Seconds: 25 },
          { hint: "02:41", segmentsWithin30Seconds: 25 },
          { hint: "04:28", segmentsWithin30Seconds: 26 },
          { hint: "09:09", segmentsWithin30Seconds: 26 },
          { hint: "11:01", segmentsWithin30Seconds: 27 },
        ],
        timestampEvidence: "temporal-overlap-only",
        semanticSupportVerified: false,
        captionSourceSpansCaptured: false,
      },
      {
        durationSeconds: 1263,
        captions: { language: "en", trackType: "auto", timedSegmentCount: 504 },
        timestampCoverage: [{ hint: "15:09", segmentsWithin30Seconds: 33 }],
        timestampEvidence: "temporal-overlap-only",
        semanticSupportVerified: false,
        captionSourceSpansCaptured: false,
      },
    ]);
    const reaction = referenceFixtures.find(({ id }) => id === "real-reaction-reference");
    expect(reaction?.expected.notes).toContain(
      "Temporal overlap is verified; semantic support is not verified.",
    );
    expect(reaction?.expected.timestampHints).toEqual([
      "15:09 (screenshot reference; temporal overlap verified; semantic support unverified)",
    ]);
  });
});
