# Shared

## Overview
Defines shared TypeScript contracts across content, Side Panel, background, offscreen, and options contexts, along with deterministic video title intent/language classification, `chrome.storage.sync` settings persistence, `chrome.storage.session` queue state management, and YouTube URL/thumbnail helpers.

## Interface
- `detectOutputLang` (`[classifier.ts:detectOutputLang]`): Returns `"ko"` if the title contains Hangul characters (`HANGUL_REGEX`), otherwise `"en"`.
- `classifyVideoIntent` (`[classifier.ts:classifyVideoIntent]`): Classifies `(title, isShorts)` into `"answer"`, `"why"`, or `"summary"`.
- `getMenuLabelForIntent` (`[classifier.ts:getMenuLabelForIntent]`): Maps `IntentType` to `"AI: Answer this"`, `"AI: Why watch?"`, or `"AI: Summary"`.
- `classifyVideo` (`[classifier.ts:classifyVideo]`): Returns `{ intent, outputLang, menuLabel }`.
- `MIN_SAVED_SUMMARIES_LIMIT` / `MAX_SAVED_SUMMARIES_LIMIT` / `DEFAULT_SETTINGS` / `SETTINGS_STORAGE_KEY` / `clampMaxSavedSummaries` / `normalizeSettings` / `getSettings` / `saveSettings` (`[storage.ts]`): Manages `ExtensionSettings` (`useBuiltInAI: false`, `maxSavedSummaries: 100`, clamped to integer `1..500`, `allowMultiExpand: false`, `autoExpandNextOnDelete: true`) in `chrome.storage.sync` (`ytAiExtensionSettings`).
- `SESSION_QUEUE_STORAGE_KEY` / `EMPTY_SESSION_QUEUE` / `getSessionQueue` / `enqueueJob` / `activateJob` / `markJobStage` / `completeJob` / `failJob` / `trimTerminalJobs` / `deleteJob` / `clearSessionQueue` / `getNextQueuedJob` / `getPendingCount` (`[queue-store.ts]`): Pure helpers and `chrome.storage.session` wrappers for the FIFO session queue (`ytAiSessionQueue`).
- `ParsedYouTubeUrl` / `extractVideoIdFromUrl` / `getThumbnailUrl` / `isValidYouTubeVideoId` / `isYouTubeWatchQueueTabUrl` (`[youtube-url.ts]`): Parses YouTube watch/Shorts/`youtu.be` URLs, derives `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` thumbnails at render time, validates video IDs, and checks whether a tab URL is eligible for Watch Queue actions.
- `YOUTUBE_INNERTUBE_DNR_RULE_ID` / `ensureYouTubeInnertubeHeaderRule` (`[youtube-dnr.ts]`): Installs a dynamic `declarativeNetRequest` rule removing `Origin` and `Referer` on extension-initiated `||youtube.com/youtubei/v1/player` requests to prevent 403 Forbidden.
- Transcript parsing helpers (`[youtube-transcript-parser.ts]`): Pure parsers for YouTube `get_panel` transcript responses, JSON3, `srv3` `<p>` XML, and timedtext `<text>` XML shared by `src/content/youtube-transcript.ts` and `src/offscreen/caption-fetcher.ts`.
- Domain & messaging types (`[types.ts]`): `IntentType`, `OutputLang`, `VerdictType`, `VideoMetadata`, `TimestampBullet`, `TranscriptSegment`, `PrefetchedYouTubeVideoData`, `JobStage`, `FallbackInfo`, `AnalysisResult`, `QueueJob`, `SessionQueueState`, `EnqueueStatus`, `AddToYouTubeQueueResponse`, `ExtensionSettings`, and `ExtensionMessage` (including `GET_VIDEO_METADATA`, `FETCH_YOUTUBE_TRANSCRIPT`, `ADD_TO_YOUTUBE_QUEUE`, and optional `prefetchedVideoData` on `RUN_OFFSCREEN_ANALYSIS`).

## Invariants
- Deterministic intent precedence: `classifyVideoIntent` evaluates `QUESTION_BAIT_PATTERNS` (`"answer"`) before `isShorts || WHY_WATCH_PATTERNS` (`"why"`), defaulting to `"summary"` (`[classifier.ts:classifyVideoIntent]`).
- Default-safe settings retrieval & clamping: `normalizeSettings` merges raw storage or partial updates over a `fallback` (defaulting to `DEFAULT_SETTINGS`), normalizes boolean fields (`useBuiltInAI`, `allowMultiExpand`, `autoExpandNextOnDelete`), and clamps finite numeric `maxSavedSummaries` to an integer in `1..500` (`[storage.ts:clampMaxSavedSummaries]`, `[storage.ts:normalizeSettings]`, `[storage.ts:getSettings]`, `[storage.ts:saveSettings]`).
- Queue invariants: `enqueueJob` blocks active/queued/ready duplicates and replaces failed duplicates; `markJobStage`, `completeJob`, and `failJob` no-op when `jobId !== activeJobId`; `completeJob` fills an empty `job.video.title` from `result.video.title` without overwriting an already-known title; `trimTerminalJobs` evicts oldest terminal jobs by `completedAt`; `deleteJob` removes any job regardless of stage and clears `activeJobId` to `null` if the deleted job was active (`[queue-store.ts]`).

## Side Effects
- Reads and writes `chrome.storage.sync` (`ytAiExtensionSettings`) and `chrome.storage.session` (`ytAiSessionQueue`).
- Registers dynamic header-stripping rules via `chrome.declarativeNetRequest.updateDynamicRules` (`[youtube-dnr.ts:ensureYouTubeInnertubeHeaderRule]`).

## Verification
- Run: `bun run test`
