export type FixturePartition = "development" | "holdout";
export type FixtureLanguage = "en" | "ko" | "unspecified";

export interface SyntheticInsightFixture {
  kind: "synthetic";
  id: string;
  partition: FixturePartition;
  language: "en" | "ko";
  scenario:
    | "late-answer"
    | "unanswered-question"
    | "chaptered-non-list"
    | "reaction"
    | "recommendation-list";
  source: {
    description: string;
    observedFacts: readonly [];
  };
  input: {
    title: string;
    captionSegments: readonly {
      id: string;
      startSeconds: number;
      endSeconds: number;
      text: string;
      provenance: "synthetic";
    }[];
    chapterHints: readonly {
      id: string;
      startSeconds: number;
      title: string;
      provenance: "synthetic";
    }[];
  };
  expected: {
    provenance: "synthetic-test-oracle";
    primaryFormat: "question" | "reaction" | "unknown" | "recommendation-list";
    outcome:
      | "answer-supported"
      | "answer-not-found"
      | "chapter-only-non-list"
      | "reaction-evidence"
      | "recommendations-supported";
    relevantCaptionIds: readonly string[];
    excludedCaptionIds?: readonly string[];
    relevantChapterIds: readonly string[];
  };
}

export interface UserSuppliedVideoReferenceFixture {
  kind: "user-supplied-video-reference";
  id: string;
  partition: "development";
  language: FixtureLanguage;
  scenario: "reaction" | "recommendation-list";
  source: {
    videoId: string;
    url: string;
    suppliedFrom: string;
    verificationStatus: "availability-metadata-verified";
    titleStatus: "available-content-omitted";
    probe: {
      durationSeconds: number;
      captions: {
        language: "en" | "ko";
        trackType: "auto";
        timedSegmentCount: number;
      };
      timestampCoverage: readonly {
        hint: string;
        segmentsWithin30Seconds: number;
      }[];
      timestampEvidence: "temporal-overlap-only";
      semanticSupportVerified: false;
      captionSourceSpansCaptured: false;
    };
    observedFacts: readonly [];
  };
  input: {
    title: null;
    captionSegments: readonly [];
    chapterHints: readonly [];
    coverage: "metadata-only";
  };
  expected: {
    evidenceStatus: "provisional-unverified";
    notes: string;
    timestampHints: readonly string[];
  };
  evaluationStatus: "not-tested";
}

export type InsightFixture = SyntheticInsightFixture | UserSuppliedVideoReferenceFixture;

export const INSIGHT_FIXTURES: readonly InsightFixture[] = [
  {
    kind: "synthetic",
    id: "synthetic-late-answer-en",
    partition: "development",
    language: "en",
    scenario: "late-answer",
    source: {
      description: "Author-created synthetic input; not derived from a real video or transcript.",
      observedFacts: [],
    },
    input: {
      title: "Why did I choose the smaller battery pack?",
      captionSegments: [
        {
          id: "late-opening",
          startSeconds: 3,
          endSeconds: 9,
          text: "My first sketch used the larger pack.",
          provenance: "synthetic",
        },
        {
          id: "late-answer",
          startSeconds: 92,
          endSeconds: 101,
          text: "The field test changed my mind: the smaller pack ran twice as long, so I chose it.",
          provenance: "synthetic",
        },
      ],
      chapterHints: [],
    },
    expected: {
      provenance: "synthetic-test-oracle",
      primaryFormat: "question",
      outcome: "answer-supported",
      relevantCaptionIds: ["late-answer"],
      relevantChapterIds: [],
    },
  },
  {
    kind: "synthetic",
    id: "synthetic-recommendation-list-en",
    partition: "development",
    language: "en",
    scenario: "recommendation-list",
    source: {
      description:
        "Author-created synthetic recommendation-list fixture; not a real video, third-party transcript, or model evaluation.",
      observedFacts: [],
    },
    input: {
      title: "Two commuter bikes I recommend for city riding",
      captionSegments: [
        {
          id: "recommendation-first",
          startSeconds: 38,
          endSeconds: 47,
          text: "My first recommendation is the Alder City 8. Its upright position and full fenders make it practical for daily rides.",
          provenance: "synthetic",
        },
        {
          id: "comparison-only",
          startSeconds: 76,
          endSeconds: 84,
          text: "I also rode the Brookline Metro for comparison; its lighter frame felt quick, but I am not recommending it here.",
          provenance: "synthetic",
        },
        {
          id: "sponsor-only",
          startSeconds: 110,
          endSeconds: 117,
          text: "This episode is sponsored by Northstar Lights. They paid for this mention; I have not tested the beam pattern, so this is not a recommendation.",
          provenance: "synthetic",
        },
        {
          id: "recommendation-second",
          startSeconds: 151,
          endSeconds: 160,
          text: "My second recommendation is the Harbor Step-Through. The low frame makes stops and starts easier, and I would choose it for a relaxed commute.",
          provenance: "synthetic",
        },
      ],
      chapterHints: [],
    },
    expected: {
      provenance: "synthetic-test-oracle",
      primaryFormat: "recommendation-list",
      outcome: "recommendations-supported",
      relevantCaptionIds: ["recommendation-first", "recommendation-second"],
      excludedCaptionIds: ["comparison-only", "sponsor-only"],
      relevantChapterIds: [],
    },
  },
  {
    kind: "synthetic",
    id: "synthetic-chaptered-non-list-ko",
    partition: "development",
    language: "ko",
    scenario: "chaptered-non-list",
    source: {
      description: "Author-created synthetic chapter hints; not copied from a real video.",
      observedFacts: [],
    },
    input: {
      title: "주말 자전거 정비 기록",
      captionSegments: [],
      chapterHints: [
        { id: "chapter-start", startSeconds: 0, title: "시작", provenance: "synthetic" },
        { id: "chapter-clean", startSeconds: 180, title: "체인 청소", provenance: "synthetic" },
        { id: "chapter-ride", startSeconds: 450, title: "시운전", provenance: "synthetic" },
      ],
    },
    expected: {
      provenance: "synthetic-test-oracle",
      primaryFormat: "unknown",
      outcome: "chapter-only-non-list",
      relevantCaptionIds: [],
      relevantChapterIds: ["chapter-start", "chapter-clean", "chapter-ride"],
    },
  },
  {
    kind: "synthetic",
    id: "synthetic-unanswered-question-en",
    partition: "holdout",
    language: "en",
    scenario: "unanswered-question",
    source: {
      description: "Author-created synthetic input; not derived from a real video or transcript.",
      observedFacts: [],
    },
    input: {
      title: "Which camera lasts longest?",
      captionSegments: [
        {
          id: "camera-comparison",
          startSeconds: 24,
          endSeconds: 32,
          text: "I compare the cameras' weight and color, but I did not test battery life.",
          provenance: "synthetic",
        },
      ],
      chapterHints: [],
    },
    expected: {
      provenance: "synthetic-test-oracle",
      primaryFormat: "question",
      outcome: "answer-not-found",
      relevantCaptionIds: [],
      relevantChapterIds: [],
    },
  },
  {
    kind: "synthetic",
    id: "synthetic-reaction-ko",
    partition: "holdout",
    language: "ko",
    scenario: "reaction",
    source: {
      description: "Author-created synthetic input; not derived from a real video or transcript.",
      observedFacts: [],
    },
    input: {
      title: "새로운 리듬을 처음 들은 반응",
      captionSegments: [
        {
          id: "reaction-expectation",
          startSeconds: 12,
          endSeconds: 17,
          text: "처음엔 더 빠르고 강한 소리일 줄 알았어요.",
          provenance: "synthetic",
        },
        {
          id: "reaction-response",
          startSeconds: 31,
          endSeconds: 38,
          text: "생각보다 부드러워서 놀랐고, 저는 이 분위기가 마음에 들어요.",
          provenance: "synthetic",
        },
      ],
      chapterHints: [],
    },
    expected: {
      provenance: "synthetic-test-oracle",
      primaryFormat: "reaction",
      outcome: "reaction-evidence",
      relevantCaptionIds: ["reaction-expectation", "reaction-response"],
      relevantChapterIds: [],
    },
  },
  {
    kind: "user-supplied-video-reference",
    id: "real-reaction-reference",
    partition: "development",
    language: "unspecified",
    scenario: "reaction",
    source: {
      videoId: "W8P89OgtwIs",
      url: "https://www.youtube.com/watch?v=W8P89OgtwIs",
      suppliedFrom: "requirements.md, Real examples and acceptance boundaries, item 1",
      verificationStatus: "availability-metadata-verified",
      titleStatus: "available-content-omitted",
      probe: {
        durationSeconds: 1263,
        captions: { language: "en", trackType: "auto", timedSegmentCount: 504 },
        timestampCoverage: [{ hint: "15:09", segmentsWithin30Seconds: 33 }],
        timestampEvidence: "temporal-overlap-only",
        semanticSupportVerified: false,
        captionSourceSpansCaptured: false,
      },
      observedFacts: [],
    },
    input: {
      title: null,
      captionSegments: [],
      chapterHints: [],
      coverage: "metadata-only",
    },
    expected: {
      evidenceStatus: "provisional-unverified",
      notes:
        "User-supplied partial-transcript summary: expected a more aggressive song, then surprise and liking. No transcript text is stored or independently verified. Temporal overlap is verified; semantic support is not verified.",
      timestampHints: [
        "15:09 (screenshot reference; temporal overlap verified; semantic support unverified)",
      ],
    },
    evaluationStatus: "not-tested",
  },
  {
    kind: "user-supplied-video-reference",
    id: "real-recommendation-reference",
    partition: "development",
    language: "unspecified",
    scenario: "recommendation-list",
    source: {
      videoId: "ukh1kxgfpmU",
      url: "https://www.youtube.com/watch?v=ukh1kxgfpmU&pp=ugUEEgJrbw%3D%3D",
      suppliedFrom: "requirements.md, Real examples and acceptance boundaries, item 2",
      verificationStatus: "availability-metadata-verified",
      titleStatus: "available-content-omitted",
      probe: {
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
      observedFacts: [],
    },
    input: {
      title: null,
      captionSegments: [],
      chapterHints: [],
      coverage: "metadata-only",
    },
    expected: {
      evidenceStatus: "provisional-unverified",
      notes:
        "User-supplied description summary: five product timestamps were provided; the opening and comparison/fictional-character exclusions are not caption-verified.",
      timestampHints: ["00:00 (supplied as opening)", "00:45", "02:41", "04:28", "09:09", "11:01"],
    },
    evaluationStatus: "not-tested",
  },
];
