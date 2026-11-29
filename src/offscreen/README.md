# Offscreen

## Overview
Executes the on-device video analysis pipeline in the extension's offscreen context: fetching YouTube captions and description chapters, classifying topics and extracting key moments via Desert Ant (`@desert-ant-labs/gist`, `@desert-ant-labs/voz`, and deterministic scoring), optionally synthesizing direct answers via browser Built-in Prompt API (Chrome Gemini Nano / Edge Phi-4-mini), and scoring verdicts via `open-jev` (without numeric bait scores) while recording per-video fallback provenance (`FallbackInfo`).

## Interface
- `BuiltInAIStatus` (`[builtin-ai.ts:BuiltInAIStatus]`): Availability union `"available" | "downloadable" | "downloading" | "unavailable"`.
- `checkBuiltInAIAvailability` (`[builtin-ai.ts:checkBuiltInAIAvailability]`): Probes `globalThis.LanguageModel.availability()` and legacy `globalThis.ai.languageModel.capabilities()`.
- `BuiltInAISynthesisResult` / `synthesizeWithBuiltInAI` (`[builtin-ai.ts:BuiltInAISynthesisResult]`, `[builtin-ai.ts:synthesizeWithBuiltInAI]`): Synthesizes a 1–2 sentence direct answer via the browser's on-device Prompt API, returning `{ text: string | null; reason?: string }`.
- `ORT_ASSET_FILES` / `OnnxConfigurableEnv` / `hasExtensionUrlResolver` / `configureOnnxRuntime` (`[onnx-runtime.ts]`): Configures `@huggingface/transformers`'s ONNX Runtime Web backend to load `.mjs`/`.wasm` from extension-local `ort/` assets with `useWasmCache = false` and `proxy = false` to satisfy MV3 CSP.
- `YouTubeVideoData` (`[caption-fetcher.ts:YouTubeVideoData]`): Interface `{ segments: TranscriptSegment[] | null; chapters: TimestampBullet[]; title?: string }` (with `title` populated from `videoDetails.title` when available).
- `parseChaptersFromDescription` (`[caption-fetcher.ts:parseChaptersFromDescription]`): Parses `MM:SS` / `HH:MM:SS` chapter lines from a video description and strips emoji pictographics.
- `fetchYouTubeVideoData` (`[caption-fetcher.ts:fetchYouTubeVideoData]`): Fetches chapters, optional title, and captions via Innertube Android `/youtubei/v1/player`, YouTube's `get_panel` transcript endpoint, and `/watch?v=` HTML fallback; parses caption tracks (`fmt=json3`, `srv3` `<p>` XML, timedtext `<text>` XML) and `get_panel` payloads via `src/shared/youtube-transcript-parser.ts`.
- `fetchYouTubeCaptions` (`[caption-fetcher.ts:fetchYouTubeCaptions]`): Returns only `segments` from `fetchYouTubeVideoData`.
- `transcribeWithVozAndAlign` (`[desert-ant.ts:transcribeWithVozAndAlign]`): Tier 2 audio transcription via lazy-loaded `@desert-ant-labs/voz`, grouping word timestamps into `TranscriptSegment[]`.
- `classifyTopicWithGist` (`[desert-ant.ts:classifyTopicWithGist]`): Classifies topic via lazy-loaded `@desert-ant-labs/gist` (`topK: 1`) with regex fallback (`inferFallbackTopic`).
- `formatTimestamp` (`[desert-ant.ts:formatTimestamp]`): Formats seconds as zero-padded `MM:SS`.
- `extractAnswerAndKeyMoments` (`[desert-ant.ts:extractAnswerAndKeyMoments]`): Deterministic selector producing `{ directAnswer, keyMoments }` from explicit chapters or scored/spaced transcript segments.
- `JevVerdictResult` / `scoreWithJev` (`[jev-scorer.ts:JevVerdictResult]`, `[jev-scorer.ts:scoreWithJev]`): Evaluates title vs. direct answer via lazy-loaded `open-jev` (`kev-0.6b`, `q4f16`), calling `configureOnnxRuntime(env)` before `OpenJev.load()` when `hasExtensionUrlResolver()` is true, to return `{ verdict, verdictSource: "open-jev" | "fallback", fallbackReason?: string }` (no numeric bait score).
- `analyzeVideoPipeline` (`[pipeline.ts:analyzeVideoPipeline]`): Orchestrates classification, caption/chapter loading (reusing optional `prefetchedVideoData` from the YouTube tab before falling back to offscreen fetching, recovering `data.title` from YouTube's player response when `inputVideo.title` is empty, reclassifying intent/outputLang, and re-fetching captions if `outputLang` changed), Gist + extractive selection, optional Built-in AI synthesis, and `open-jev` verdict scoring, emitting optional `onProgress("fetching" | "analyzing")` callbacks and returning `AnalysisResult` with `fallback: FallbackInfo`.

## Invariants
- Prompt API session cleanup: `synthesizeWithBuiltInAI` always calls `session?.destroy?.()` in `finally` and truncates `transcriptSnippet` to `2200` characters (`[builtin-ai.ts:synthesizeWithBuiltInAI]`).
- Explicit fallback provenance: `analyzeVideoPipeline` records `FallbackInfo` (`summarySource`, `verdictSource`, `reasons`) whenever Built-in AI is disabled/unavailable/fails, captions are missing, or `open-jev` falls back (`[pipeline.ts:analyzeVideoPipeline]`, `[jev-scorer.ts:scoreWithJev]`).
- Caption track priority: `selectBestCaptionTrack` prefers manual tracks matching `preferredLang`, then ASR matching `preferredLang`, then English (`en`), then the first available track (`[caption-fetcher.ts:selectBestCaptionTrack]`).
- Empty-title recovery: when `inputVideo.title` is empty, `analyzeVideoPipeline` recovers `data.title` from YouTube's player response, reclassifies intent/`outputLang`, and re-fetches captions if `outputLang` changed (`[pipeline.ts:analyzeVideoPipeline]`).
- Chapter precedence and moment spacing: `extractAnswerAndKeyMoments` surfaces up to `10` chapters when `chapters.length >= 2`; otherwise it selects `3`–`10` transcript moments separated by at least `25s` (`segments.length > 10`) or `10s` (`[desert-ant.ts:extractAnswerAndKeyMoments]`).
- Built-in AI gating: `analyzeVideoPipeline` invokes `synthesizeWithBuiltInAI` only when `settings.useBuiltInAI` is `true` and `fullText.length > 0` (`[pipeline.ts:analyzeVideoPipeline]`).

## Side Effects
- Performs network `fetch` calls to `https://www.youtube.com/youtubei/v1/player?prettyPrint=false`, `https://www.youtube.com/watch?v=<videoId>` (`credentials: "include"`), and YouTube caption track `baseUrl` (`fmt=json3` then raw `baseUrl`, `credentials: "include"`) (`[caption-fetcher.ts:fetchYouTubeVideoData]`, `[caption-fetcher.ts:downloadAndParseTrack]`).
- Lazily imports and caches module-level on-device model singletons (`vozInstance`, `gistInstance`, `jevInstance`) (`[desert-ant.ts:vozInstance]`, `[desert-ant.ts:gistInstance]`, `[jev-scorer.ts:jevInstance]`).
- Creates and destroys browser on-device `LanguageModel` / `ai.languageModel` sessions (`[builtin-ai.ts:synthesizeWithBuiltInAI]`).
- Logs fallback warnings via `console.warn` (`[builtin-ai.ts:synthesizeWithBuiltInAI]`, `[caption-fetcher.ts:fetchYouTubeVideoData]`, `[desert-ant.ts:transcribeWithVozAndAlign]`, `[desert-ant.ts:classifyTopicWithGist]`, `[jev-scorer.ts:scoreWithJev]`).

## Verification
- Run: `bun run test`
