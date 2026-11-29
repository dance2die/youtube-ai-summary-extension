# Chrome/Edge Side Panel with Sequential Analysis Queue & Master/Detail Feed

* **Author:** Sung
* **Status:** Approved
* **Date:** 2026-11-27

--------------------------------------------------------------------------------

## Overview

This design replaces the extension's DevTools Console output (`src/content/console-ui/`) with a Chrome and Edge Side Panel UI backed by a session-scoped, one-at-a-time analysis queue. While browsing YouTube (typically the homepage or feed), a viewer can queue multiple videos from either a card's 3-dot (`⋮`) menu or the browser right-click context menu (`🤖`), receive immediate badge and toast confirmation without leaving the page, and open the Side Panel from the toolbar icon to track live analysis stages and read completed summaries in a master/detail layout. All inference stays on-device with no external AI API.

## The Problem

Today, the extension has three usability gaps that limit it to a developer prototype:

1. **DevTools Console is not a viewer UI.** Summaries render into Chrome/Edge DevTools via Text.js (`src/content/console-ui/`). Viewers do not keep DevTools open while browsing YouTube, and closing or clearing the console loses the result.
2. **One-video-at-a-time output with no queue or progress feedback.** Clicking "AI: Summary" on a video card prefetches captions and logs one result when finished. Viewers browsing a homepage full of thumbnails cannot queue several videos to analyze while they keep scrolling, and they see no stage-by-stage progress while local inference runs.
3. **Silent fallback ambiguity.** When `open-jev` (the local ONNX/WASM verdict classifier) fails to load, `src/offscreen/jev-scorer.ts` silently returns a heuristic `"CONFIRMED"` or `"EXAGGERATED"` verdict. When Browser Built-in AI (the browser's on-device Prompt API) is disabled or fails, the pipeline falls back to extractive caption selection via Desert Ant (the local topic-tagging and extractive-selection library) without flagging per-video fallback status in a dedicated reader UI.

**Proposed Solution:** Replace the DevTools Console output with an isolated React Side Panel (`entrypoints/sidepanel/`, `src/sidepanel/`) driven by a sequential (1-at-a-time) FIFO queue stored in `chrome.storage.session`, as detailed in **Technical Plan (Architecture)** below.

## Goals

* **G1 — Complete DevTools replacement:** Remove `src/content/console-ui/`, `@textjs/core`, `@textjs/react`, and the `window.ytai.*` console command bridge, and deliver an isolated React Side Panel UI that builds and runs in both Chrome (`bun run build`) and Edge (`bun run build:edge`).
* **G2 — Dual YouTube enqueue entry points:** Keep both the injected 3-dot (`⋮`) card menu item and the right-click context menu item (`yt-ai-insight-context-item`) on `*://*.youtube.com/*`, with the right-click menu labeled with the `🤖` prefix and `(&X)` keyboard mnemonic (`🤖 ${menuLabel} (&X)`).
* **G3 — Sequential 1-at-a-time queue with live stage progress:** Allow viewers to queue multiple videos silently while browsing, process one video at a time in FIFO order, and display per-item stage progress (`Queued` → `Fetching captions` → `Analyzing` → `Ready` / `Failed`) in a unified list.
* **G4 — Duplicate-enqueue guard and feedback:** Check whether a video is already queued, active, or ready in the current session before enqueueing; block active/ready duplicates with a status-specific in-page toast, allow re-enqueueing failed videos by replacing the failed entry, and update the toolbar icon badge with the pending/active count.
* **G5 — Unified Master/Detail reading flow:** Clicking a completed summary opens a Detail view with a sticky `← Back` header, a collapsible sticky status strip while background jobs run, a non-clickable thumbnail, a read-only timeline, and a plain new-tab link to YouTube.
* **G6 — Verdicts without bait scores & per-video fallback visibility:** Display `open-jev` text verdicts (`CONFIRMED`, `EXAGGERATED`, `MYTH / CLICKBAIT`, `SPOILER`) with no numeric bait score (explicitly overriding `docs/specs/video-type-aware-insights/requirements.md` R6.4), drop `baitLevel` scoring in `open-jev`, and show an explicit per-video fallback indicator in the Side Panel whenever `open-jev` or Browser Built-in AI fell back.
* **G7 — Session-scoped lifecycle & configurable retention:** Keep queue and results in `chrome.storage.session` (surviving MV3 service-worker idle sleep during a session, resetting on browser restart or non-`/watch` `youtube.com` page reload), with terminal-item delete (`×`), Clear All, and a configurable terminal-item cap (`maxSavedSummaries`, default `100`, oldest evicted first by `completedAt`).
* **G8 — Direct Side Panel access & `⚙️` configuration page:** Configure the toolbar icon to open the Side Panel directly (`openPanelOnActionClick: true`, removing `entrypoints/popup/` and declaring `action: {}` in `wxt.config.ts`), and place a `⚙️` button in the Side Panel header opening `entrypoints/options/` (`SettingsPanel.tsx`) with all configurable options (`useBuiltInAI` and `maxSavedSummaries`).
* **G9 — On-device inference:** Run all inference locally with no external AI API calls.

## Non-Goals

* **NG1 — No DevTools console fallback:** No `window.ytai.*` bridge or console rendering mode.
* **NG2 — No cross-session persistence:** Queue items and summaries do not persist across browser restarts or feed reloads.
* **NG3 — No job cancellation or retry controls:** Users cannot cancel a queued/running job or click a retry button on a failed job; terminal (`ready`/`failed`) items can be deleted or cleared, and a failed video can be re-queued from YouTube.
* **NG4 — No programmatic Side Panel auto-open:** Enqueueing from YouTube never calls `chrome.sidePanel.open()` and there is no auto-open setting.
* **NG5 — No YouTube Watch Queue integration, Copy action, or clickable thumbnails/timestamps:** Thumbnails and timeline items are non-clickable; no DOM/Polymer native queue automation or `ytai.jump()` seeking (explicitly overriding `requirements.md` R7.4). *(Partially superseded for Detail view Watch Queue integration by [add-to-youtube-queue.md](./add-to-youtube-queue.md); thumbnails, timestamps, and Copy remain out of scope.)*
* **NG6 — No separate `Queues` tab:** Queue status and completed summaries share one unified master list.
* **NG7 — No parallel video analysis:** One job executes at a time.
* **NG8 — No numeric bait scores or bait meters:** Numeric clickbait scores are removed from both scoring and UI.
* **NG9 — No search, folders, tags, or cross-device sync for summaries:** History management is limited to the configurable session cap, per-item delete, and Clear All.
* **NG10 — Not closing the `video-type-aware-insights` local-model quality gate (Task 0.3):** This design reuses the existing offscreen pipeline so future format-specific insight templates (`requirements.md` R1.3 and `coverage`, deferred until `tasks.md` Task 3.1) integrate without changing queue or storage interfaces.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: Queue Multiple Videos While Browsing YouTube

* **Given:** The extension is installed in Chrome or Edge, the user is on `https://www.youtube.com/`, and the Side Panel is closed.
* **When:** The user clicks *"AI: Summary"* from the 3-dot (`⋮`) menu on Video A, right-clicks Video B and selects *"🤖 AI: Summary (&X)"* (or its intent-specific `menuLabel` from `src/shared/classifier.ts` formatted as `🤖 ${menuLabel} (&X)`), and then attempts to queue Video A a second time.
* **Then:**
  * Video A and Video B are added to the session queue immediately without opening DevTools or programmatically opening the Side Panel.
  * An in-page toast confirms Video A and Video B were queued; attempting to queue Video A again does not create a duplicate entry and shows a status-specific duplicate toast (*"Already in AI summary queue"* or *"Summary already ready"*).
  * The toolbar badge shows the active/pending job count (e.g., `2`).
  * Video A processes first while Video B waits in `Queued` state.

### CUJ 2: Monitor Live Progress and Read a Completed Summary in Master/Detail

* **Given:** Video A has completed analysis and Video B is currently in the `Analyzing` stage (with Video C in `Queued`).
* **When:** The user clicks the extension toolbar icon to open the Side Panel, sees the unified list, and clicks Video A's card.
* **Then:**
  * Clicking the toolbar icon opens the Side Panel directly (no Settings popup).
  * The master list (ordered FIFO by `enqueuedAt` ascending) shows Video A (`Ready`, with thumbnail, title, and verdict badge), Video B (`Analyzing`), and Video C (`Queued`) without tab switching.
  * Clicking Video A transitions via stack navigation to the Detail view, showing the summary, read-only timeline, and plain "Open on YouTube" new-tab link, while a collapsible sticky status strip tracks Video B and Video C until they finish.

### CUJ 3: Inspect Per-Video Fallback Status

* **Given:** Browser Built-in AI is disabled or unavailable, or `open-jev` fails to initialize for Video A.
* **When:** Video A completes analysis and the user views its card and Detail view in the Side Panel.
* **Then:**
  * Video A's card in the Master list displays a compact fallback badge, and the Detail view displays a fallback notice banner listing the specific reason(s) (`fallback.reasons`) so the user knows fallback logic ran instead of full model inference.

### CUJ 4: Configure Options and Reset Session State

* **Given:** The Side Panel is open with completed/failed items.
* **When:** The user clicks the `⚙️` icon in the Side Panel header, updates `maxSavedSummaries` (e.g., from `100` to `25`) or toggles `useBuiltInAI`, and later reloads the `https://www.youtube.com/` feed page.
* **Then:**
  * Settings save to `chrome.storage.sync`; lowering `maxSavedSummaries` immediately trims `chrome.storage.session` via a `chrome.storage.sync.onChanged` listener in Background (evicting oldest terminal `ready`/`failed` items by `completedAt`).
  * Reloading a non-`/watch` `youtube.com` feed page clears `chrome.storage.session`, shows the empty state in the Side Panel, and clears the toolbar badge (whereas opening or reloading a `/watch` tab does not wipe the session).

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### System Architecture & Data Flow

The extension splits across five MV3 execution contexts (built with WXT, the Web Extension Tools bundler):

```text
+-----------------------------------+        +------------------------------------------+
| YouTube Tab (Content Script)      |        | Background Service Worker                |
| entrypoints/youtube.content.ts    |        | entrypoints/background.ts                |
| - 3-dot (⋮) menu item             |        | - Context menu (🤖 prefix, idempotent)   |
| - Hover/right-click card cache    |  msg   | - openPanelOnActionClick: true           |
| - Sync ENQUEUE_VIDEO (no fetch)   +------->+ - Sole writer to chrome.storage.session  |
| - In-page toast (Queued/Dup)      |<-------+   (serialized via writeChain mutex)      |
| - Feed reload RESET_SESSION_QUEUE |  resp  | - FIFO runner + badge updater + timeout  |
+-----------------------------------+        +-------+----------------------------+-----+
                                                     |                            |
                                          chrome.runtime.sendMessage       chrome.storage
                                          (RUN_OFFSCREEN_ANALYSIS +       .session & .sync
                                           ANALYSIS_PROGRESS ticks)               |
                                                     |                            |
                                                     v                            v
+-----------------------------------+        +------------------------------------------+
| Offscreen Document                |        | Extension Pages (React)                  |
| entrypoints/offscreen/main.ts     |        | 1. Side Panel (entrypoints/sidepanel/)   |
| - Stage 1: Fetching captions      |        |    - Read-only storage.session listener  |
| - Stage 2: Desert Ant + optional  |        |    - Sends DELETE_JOB / CLEAR_SESSION    |
|   Built-in AI + open-jev verdict  |        |    - Unified Master/Detail feed          |
|   (no baitLevel)                  |        |    - ⚙️ opens Options page               |
| - Sends ANALYSIS_PROGRESS ticks   |        | 2. Options (entrypoints/options/)        |
+-----------------------------------+        |    - useBuiltInAI + maxSavedSummaries    |
                                             +------------------------------------------+
```

### Legacy Removal Scope

To satisfy G1 and G8, the following legacy surfaces are removed completely:
* `src/content/console-ui/` (`M3Card.tsx`, `render.tsx`, `theme.ts`, tests, README) and `@textjs/core`, `@textjs/react` from `package.json`.
* `entrypoints/ytai-main.content.ts` (`window.ytai.*` DevTools command bridge) and all console-UI listeners in `entrypoints/youtube.content.ts`.
* `entrypoints/popup/` (`index.html`, `main.tsx`, `README.md`) and `src/options/popup-layout.ts`.

### Data Contracts & Storage Split

1. **Preferences (`chrome.storage.sync`, key `ytAiExtensionSettings`):**
   * `useBuiltInAI: boolean` (default `false`).
   * `maxSavedSummaries: number` (default `100`, clamped to integer `1..500`).
2. **Session Queue & Results (`chrome.storage.session`, single key `ytAiSessionQueue`):**
   * Remains at default `TRUSTED_CONTEXTS` access level (content scripts never access `chrome.storage.session` directly).
   * Survives MV3 service-worker idle sleep during an active session, clears automatically on browser close, and is explicitly cleared on feed reload or manual Clear All.
   * Never stores raw `TranscriptSegment[]`; captions are fetched only when a job reaches the front of the queue in the offscreen worker.
   * `thumbnailUrl` is **not** stored in `VideoMetadata`; it is derived at render time in `src/sidepanel/` from `video.videoId` (`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`) with an `onError` placeholder fallback.
   * Core types in `src/shared/types.ts` (existing `IntentType`, `OutputLang`, `VerdictType`, and `TimestampBullet` `{ seconds, timeLabel, text }` are preserved unchanged):

```ts
export type JobStage = "queued" | "fetching" | "analyzing" | "ready" | "failed";

export interface FallbackInfo {
  summarySource: "builtin-ai" | "extractive";
  verdictSource: "open-jev" | "fallback";
  reasons: string[];
}

export interface AnalysisResult {
  video: VideoMetadata;
  intent: IntentType;
  outputLang: OutputLang;
  topicTag: string;
  verdict: VerdictType;
  directAnswer: string;
  keyMoments: TimestampBullet[];
  fallback: FallbackInfo;
  transcriptSource: "youtube-captions" | "metadata-fallback";
}

export interface QueueJob {
  jobId: string;
  video: VideoMetadata;
  stage: JobStage;
  enqueuedAt: number;
  completedAt?: number; // Always set when transitioning to "ready" or "failed"
  result?: AnalysisResult;
  error?: string;
}

export interface SessionQueueState {
  jobs: QueueJob[];
  activeJobId: string | null;
}

export type EnqueueStatus = "queued" | "duplicate-queued" | "duplicate-ready";
```

3. **Extension Messages (`ExtensionMessage` union in `src/shared/types.ts`):**
   * `UPDATE_CONTEXT_MENU`: `{ type: "UPDATE_CONTEXT_MENU"; video: VideoMetadata }` (sent by content script on hover/contextmenu; updates `lastContextVideo` in SW memory and updates the `🤖 ${menuLabel} (&X)` title via `src/shared/classifier.ts`, which remains unchanged).
   * `GET_VIDEO_METADATA`: `{ type: "GET_VIDEO_METADATA"; videoId: string }` (sent from background to the clicked YouTube tab/frame on context-menu click to resolve card metadata via `findVideoMetadataById`).
   * `ENQUEUE_VIDEO`: `{ type: "ENQUEUE_VIDEO"; video: VideoMetadata }` → async `sendResponse({ status: EnqueueStatus })` (background listener returns `true`).
   * `QUEUE_TOAST`: `{ type: "QUEUE_TOAST"; status: EnqueueStatus; title: string }` (sent from background to active YouTube tab after right-click context menu enqueue).
   * `DELETE_JOB`: `{ type: "DELETE_JOB"; jobId: string }` (sent from Side Panel to background; removes terminal `ready`/`failed` job).
   * `CLEAR_SESSION_QUEUE`: `{ type: "CLEAR_SESSION_QUEUE" }` (sent from Side Panel to background).
   * `RESET_SESSION_QUEUE`: `{ type: "RESET_SESSION_QUEUE" }` (sent from content script on non-`/watch` reload).
   * `FETCH_YOUTUBE_TRANSCRIPT`: `{ type: "FETCH_YOUTUBE_TRANSCRIPT"; videoId: string; preferredLang: OutputLang }` → `PrefetchedYouTubeVideoData` (`{ segments: TranscriptSegment[] | null; chapters: TimestampBullet[]; title?: string }`), sent from background (`prefetchTranscriptFromYouTubeTab`) to an open YouTube tab's content script (`entrypoints/youtube.content.ts` → `src/content/youtube-transcript.ts`, parsing via `src/shared/youtube-transcript-parser.ts`) to fetch transcripts via YouTube's same-origin `get_panel` endpoint before falling back to offscreen fetching.
   * `RUN_OFFSCREEN_ANALYSIS`: `{ type: "RUN_OFFSCREEN_ANALYSIS"; jobId: string; video: VideoMetadata; settings: ExtensionSettings; prefetchedVideoData?: PrefetchedYouTubeVideoData }` → resolves with `ANALYSIS_RESULT` or `ANALYSIS_ERROR`.
   * `ANALYSIS_PROGRESS`: `{ type: "ANALYSIS_PROGRESS"; jobId: string; stage: "fetching" | "analyzing" }` (fire-and-forget stage update from offscreen to background).
   * `ANALYSIS_RESULT`: `{ type: "ANALYSIS_RESULT"; jobId: string; result: AnalysisResult }`.
   * `ANALYSIS_ERROR`: `{ type: "ANALYSIS_ERROR"; jobId: string; error: string }`.
   * `ADD_TO_YOUTUBE_QUEUE`: `{ type: "ADD_TO_YOUTUBE_QUEUE"; videoId: string }` → `AddToYouTubeQueueResponse` (`{ ok: boolean; error?: string }`), sent directly from the Side Panel to the active YouTube tab's top frame; defined in [add-to-youtube-queue.md](./add-to-youtube-queue.md) and not routed through background.

### Sequential Queue Runner, Single-Writer Ownership & Fault Isolation

1. **Single-Writer Serialization (`entrypoints/background.ts`):**
   * `entrypoints/background.ts` is the sole writer to `chrome.storage.session` (`ytAiSessionQueue`). All mutations (`ENQUEUE_VIDEO`, `ANALYSIS_PROGRESS`, `ANALYSIS_RESULT`, `ANALYSIS_ERROR`, `DELETE_JOB`, `CLEAR_SESSION_QUEUE`, `RESET_SESSION_QUEUE`, and `chrome.storage.sync.onChanged` trims) execute sequentially through an in-memory promise chain (`writeChain = writeChain.then(...)`) to eliminate read-modify-write races.
   * `src/sidepanel/useSessionQueue.ts` is a read-only subscriber to `chrome.storage.session.onChanged` and dispatches `DELETE_JOB` / `CLEAR_SESSION_QUEUE` messages to background.
2. **Synchronous Enqueue, Duplicate Guard & Context Menu (`🤖`):**
   * `chrome.contextMenus.create` runs idempotently inside `onInstalled` (clearing or ignoring duplicate ID errors) with initial title `"🤖 AI: Summary (&X)"`. `src/shared/classifier.ts` is unchanged; only `entrypoints/background.ts` formats `🤖 ${menuLabel} (&X)` via `formatContextMenuTitle` when updating `yt-ai-insight-context-item`.
   * `lastContextVideo` stays in SW memory (avoiding 40ms `pointerenter` writes to `chrome.storage.session`). On `contextMenus.onClicked`, if `info.linkUrl` contains a video ID (parsed via shared `extractVideoIdFromUrl` moved to `src/shared/youtube-url.ts`), background checks `lastContextVideo?.videoId === parsed.videoId`; if missing or mismatched, it queries the clicked tab/frame via `GET_VIDEO_METADATA`, and if still unavailable constructs placeholder `VideoMetadata` with empty `title: ""` (never using the URL; empty channel/duration/views, `isShorts: info.linkUrl.includes("/shorts/") || parsed.isShorts`). The Side Panel renders a `"YouTube video"` placeholder until the offscreen pipeline (`pipeline.ts` / `completeJob`) recovers the real title from YouTube's player response (`videoDetails.title`). If neither `lastContextVideo` nor a valid `info.linkUrl` video ID exists, the click is a silent no-op.
   * Duplicate check by `video.videoId`:
     * If existing job is `"queued"`, `"fetching"`, or `"analyzing"` → return `"duplicate-queued"` (toast: *"Already in AI summary queue"*).
     * If existing job is `"ready"` → return `"duplicate-ready"` (toast: *"Summary already ready"*).
     * If existing job is `"failed"` → remove the failed entry and append a fresh `"queued"` job → return `"queued"` (toast: *"Queued for AI summary"*).
3. **1-at-a-Time Offscreen Execution, Crash Recovery & Timeout:**
   * Keep the existing `chrome.runtime.sendMessage` (`RUN_OFFSCREEN_ANALYSIS`) request/response pattern in `entrypoints/offscreen/main.ts` and emit two fire-and-forget `ANALYSIS_PROGRESS` messages (`"fetching"`, `"analyzing"`).
   * Guard dispatch in `entrypoints/background.ts` with `let isOffscreenRunning = false` so a second job never launches concurrently while an offscreen call is still settling (even after `Clear` or `Reset`).
   * Wrap `sendMessage(RUN_OFFSCREEN_ANALYSIS)` in a bounded `Promise.race` per-job watchdog timeout (e.g., 120s). On timeout or rejected `sendMessage` (offscreen crash/close), call `chrome.offscreen.closeDocument()` if timed out, mark the job `"failed"` (if it is still `state.activeJobId`), clear `activeJobId`, and advance to the next `"queued"` job.
   * **Stale-job guard:** `markJobStage`, `completeJob`, and `failJob` no-op whenever `jobId !== state.activeJobId`, automatically ignoring late events from jobs removed by `Clear` or `Reset`.
   * **SW startup reconciliation:** On background startup/wake, if `state.activeJobId !== null` and `!isOffscreenRunning`, mark the orphaned job `"failed"` (`"Interrupted by browser or worker restart"`), clear `activeJobId`, re-sync the toolbar badge, and resume any remaining `"queued"` jobs.
4. **Uniform Eviction & Toolbar Badge:**
   * One helper `trimTerminalJobs(state, maxSavedSummaries)` evicts the oldest terminal (`"ready"` or `"failed"`) jobs by `completedAt` whenever terminal count exceeds `maxSavedSummaries`. It runs on job completion/failure and inside a `chrome.storage.sync.onChanged` listener in `entrypoints/background.ts`.
   * Toolbar badge displays `String(pendingCount)` where `pendingCount` is the count of `"queued" | "fetching" | "analyzing"` jobs, or `""` when `0`, styled with background `#1E1F22` and text `#FFFFFF`, re-synced on SW startup and every queue transition.
5. **Stateless Feed-Only Reload Reset:**
   * On startup in `entrypoints/youtube.content.ts`, check `performance.getEntriesByType("navigation")[0]?.type === "reload"` **and** `!location.pathname.startsWith("/watch")`. Only then send `RESET_SESSION_QUEUE`. Opening or reloading a `/watch` tab from the Side Panel does not wipe the homepage session queue.
6. **Per-Video Fallback Provenance (`open-jev` & Built-in AI):**
   * `src/offscreen/jev-scorer.ts` removes `baitLevel` from `jevInstance.decide()` (and deletes unused `score` import, `BAIT_SCALE_TO_SCORE`, and `fallbackBaitScore`), returning `{ verdict, verdictSource: "open-jev" | "fallback", fallbackReason?: string }` (including when line 48's non-throwing falsy fallback triggers).
   * `src/offscreen/builtin-ai.ts` returns `{ text: string | null; reason?: string }` so `src/offscreen/pipeline.ts` records accurate `FallbackInfo.reasons` (e.g., *"Built-in AI disabled in settings"*, *"Browser Prompt API unavailable"*, *"Browser model download required"*, *"No captions available — metadata fallback used"*, *"open-jev fallback verdict used"*).

### Isolated Side Panel UI (`entrypoints/sidepanel/`, `src/sidepanel/`)

* **Manifest & Toolbar Behavior (`wxt.config.ts`, `entrypoints/background.ts`):**
  * Add `"sidePanel"` and `"declarativeNetRequestWithHostAccess"` (for `src/shared/youtube-dnr.ts` stripping `Origin`/`Referer` on YouTube Innertube `/youtubei/v1/player` requests) to `manifest.permissions`, remove unused `"scripting"`, preserve existing `host_permissions: ["*://*.youtube.com/*"]`, declare `name: "Local AI Summaries for YouTube"`, custom `icons` (`public/icon/{16,32,48,128}.png`), and `action: { default_title: "Local AI Summaries for YouTube", default_icon: ... }` so WXT emits `"action"` after `entrypoints/popup/` is deleted, and register a `build:publicAssets` hook bundling local ONNX Runtime Web assets (`ort/ort-wasm-simd-threaded.asyncify.{mjs,wasm}` for `src/offscreen/onnx-runtime.ts`).
  * Call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` on install and startup.
* **Master View (`src/sidepanel/MasterList.tsx`, `src/sidepanel/SidePanelApp.tsx`, `src/sidepanel/sidepanel.css`):**
  * Typography scales with the active browser tab's zoom factor via `rem` units and `useTabZoom` (`src/sidepanel/useTabZoom.ts`); interactive hover/focus styling lives in `src/sidepanel/sidepanel.css`.
  * Sticky header: title (`AI Summaries`), `Clear` button (sends `CLEAR_SESSION_QUEUE`), and `⚙️` button calling `chrome.runtime.openOptionsPage()`.
  * Unified list ordered FIFO (`enqueuedAt` ascending): active/queued items display live stage text (`Queued`, `Fetching captions…`, `Analyzing…`) with no delete button (matching NG3); terminal items (`ready` and `failed`) display derived thumbnail (non-clickable, with `onError` placeholder), title (or `"YouTube video"` placeholder if unknown), `open-jev` verdict badge (for `ready`, no numeric bait score) or failure message (for `failed`), compact fallback badge when fallback occurred, and a per-item delete (`×`) button (sends `DELETE_JOB`). Clicking a `"ready"` card selects it for Detail view.
* **Detail View (`src/sidepanel/DetailView.tsx`, `src/sidepanel/fallback-copy.ts`):**
  * Unified sticky header wrapper combining the top bar (`← Back` button and `⚙️` icon) and the collapsible background-queue strip directly below it (visible only while `queued`/`fetching`/`analyzing` jobs exist; shows active job title snippet, an inline SVG hourglass icon with the stage label, and queued count; clicking returns to Master; hidden when idle).
  * Body: non-clickable thumbnail, video title, a tab-aware `"Add to queue"` button directly above a plain `"Open on YouTube ↗"` link (`target="_blank" rel="noopener noreferrer"`; the button is specified in [add-to-youtube-queue.md](./add-to-youtube-queue.md)), verdict badge, explicit per-video fallback notice banner mapped via `describeFallback(result)` (`src/sidepanel/fallback-copy.ts`) with categorized user-friendly copy and an optional `"Open Settings →"` link button whenever fallback occurred, summary text (`directAnswer`), and read-only (non-clickable) timeline list (`keyMoments`).
  * Additional back navigation: an always-reachable floating bottom-left `← Back` button and the `Alt+ArrowLeft` keyboard shortcut (active only while Detail view is open).
* **Options Page (`src/options/SettingsPanel.tsx`):**
  * Provides `useBuiltInAI` toggle, `maxSavedSummaries` retention cap (`1–500`, default `100`), a live Prompt API status badge with `"Refresh status"`, and Chrome/Edge browser tabs with a 2-step on-device model download guide (`chrome://on-device-internals` / `edge://on-device-internals`).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Cross-Session Persistence (`chrome.storage.local` or `IndexedDB`)

* **Pros:** Summaries and queued videos would survive browser restarts and YouTube page refreshes.
* **Cons:** Requires long-term storage hygiene and stale-queue handling across days. `localStorage` is unavailable in MV3 background service workers, and `IndexedDB` adds schema boilerplate without `chrome.storage.onChanged` reactivity.
* **Reason for Rejection:** Rejected by author: session-only state (`chrome.storage.session`) that starts fresh on browser restart or feed reload keeps the lifecycle predictable and avoids stale queues.

### Alternative B: Running-Job Cancellation and Retry Controls

* **Pros:** Users could abort a slow inference mid-run or re-run a failed job from the Side Panel.
* **Cons:** `open-jev` (ONNX/WASM) and `LanguageModelSession.prompt()` are not preemptible mid-forward-pass, requiring `AbortSignal` plumbing across every stage and extra UI state transitions.
* **Reason for Rejection:** Rejected by author: omitting cancellation and retry buttons avoids `AbortController` plumbing; failed items display their error reason, can be deleted, and can be re-queued from YouTube.

### Alternative C: YouTube Native Watch Queue Integration & Clickable Thumbnails

* **Pros:** Clicking a saved video's thumbnail while on `youtube.com` could append it directly to YouTube's miniplayer watch queue.
* **Cons:** `triggerAddToQueueOnCard` depends on a live DOM video card absent for off-page summaries, requiring MAIN-world Polymer action hooks that break when YouTube changes its DOM.
* **Reason for Rejection:** Rejected by author: non-clickable thumbnails paired with a plain new-tab link to YouTube eliminate DOM/Polymer coupling. *(Superseded for Detail view Watch Queue integration by [add-to-youtube-queue.md](./add-to-youtube-queue.md), which uses an explicit "Add to queue" button and a card-independent MAIN-world `addToPlaylistCommand` bridge.)*

### Alternative D: Programmatic Side Panel Auto-Open (`chrome.sidePanel.open()`)

* **Pros:** Clicking *"AI: Summary"* on a YouTube card could automatically open the Side Panel.
* **Cons:** `chrome.sidePanel.open()` requires an active user gesture; crossing from an injected YouTube 3-dot DOM menu item through `chrome.runtime.sendMessage` to the background service worker loses gesture reliability across Chrome and Edge builds and adds an extra setting toggle.
* **Reason for Rejection:** Rejected by author: enqueueing runs silently in the background with badge and toast feedback, and users open the Side Panel manually via the toolbar icon (`openPanelOnActionClick: true`).

### Alternative E: Clickable Timestamps / Timeline Skip

* **Pros:** Clicking a timestamp in the Detail view could jump directly to that offset in YouTube.
* **Cons:** Adds URL/player seeking logic and previously conflicted with YouTube's native watch queue (which ignores `?t=123s` offsets).
* **Reason for Rejection:** Rejected by author: displaying timestamps as read-only text decouples the Detail view from YouTube's player state.

### Alternative F: Separate `Queues` Tab

* **Pros:** Separates pending/running jobs from completed summaries into two dedicated views.
* **Cons:** In a narrow (~360px) Side Panel, hiding pending/running jobs behind a second tab forces viewers queuing multiple videos from the YouTube homepage to switch views just to see whether their videos are processing.
* **Reason for Rejection:** Rejected by author: a unified Master list shows live job progress alongside completed summaries without view switching.

### Alternative G: Content-Script Caption Prefetch at Click Time & Stateful `chrome.runtime.Port`

* **Pros:** Content-script prefetch uses the YouTube tab's same-origin context immediately on click; a stateful `Port` allows bidirectional streaming.
* **Cons:** Content-script prefetch fires concurrent network requests on rapid queueing and bloats queued entries with raw `TranscriptSegment[]`. A persistent `Port` adds `onDisconnect`/heartbeat lifecycle complexity for a 2-stage sequential pipeline where existing `sendMessage` + `ANALYSIS_PROGRESS` already auto-rejects on offscreen crash.
* **Reason for Rejection:** Deferring caption fetches to the sequential offscreen worker keeps enqueueing synchronous, and keeping `sendMessage` + `ANALYSIS_PROGRESS` avoids `Port` lifecycle machinery.

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Privacy & On-Device Boundary:** Zero external AI API calls. Video titles, transcripts, and summaries remain local inside the browser (`chrome.storage.session` and offscreen worker). Only YouTube caption/metadata fetches (`host_permissions: ["*://*.youtube.com/*"]`) and browser-managed model assets use the network.
* **Memory & Latency:** Processing one video at a time prevents concurrent WASM/WebGPU OOM crashes in the offscreen document. Removing `baitLevel` from `open-jev` reduces per-video inference work. Excluding raw `TranscriptSegment[]` from `chrome.storage.session` keeps an estimated ~5 KB per summary (~0.5 MB for 100 summaries, ~2.5 MB at the 500 cap — within the 10 MB `chrome.storage.session` quota).
* **Cross-Browser Compatibility:** Must build with zero errors and run without runtime exceptions on both Chrome (`bun run build`) and Edge (`bun run build:edge`) using MV3 `chrome.sidePanel`, `chrome.storage.session`, `chrome.storage.sync`, `chrome.action`, and `chrome.offscreen` APIs.

--------------------------------------------------------------------------------

## Additional Resources

* [Requirements: Video-Type-Aware Insights](../specs/video-type-aware-insights/requirements.md) — Active insight-quality spec. Explicit overrides/deferrals in this design: **R6.4** (keeps `open-jev` text verdicts without numeric bait scores), **R7.4** (removes Watch Queue, Copy, and `ytai.jump()`), and temporary deferral of **R1.3** / `coverage` until `tasks.md` Task 3.1.
* [Design: Video-Type-Aware Insights](../specs/video-type-aware-insights/design.md) — Upstream local-inference pipeline design that this Side Panel reuses.
* [Tasks: Video-Type-Aware Insights](../specs/video-type-aware-insights/tasks.md) — Current task status and offscreen/model observations (Tasks 5.1–5.2 are superseded by this Side Panel UI).
* [Chrome Side Panel API Documentation](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) — Reference for `chrome.sidePanel.setPanelBehavior`.

## Future Improvements

* **Plug in `video-type-aware-insights` structured templates:** Once Task 0.3's local-model quality gate closes, render format-specific headings (`Direct Answer`, `Recommendations`, `Creator's Reaction`) inside `DetailView.tsx` without changing queue or storage interfaces.
* **Client-side title filter:** If users raise `maxSavedSummaries` near `500`, add a title filter input in `MasterList.tsx`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All changes below are grouped into one unified implementation list ordered to respect file and type dependencies across git worktrees (maximum 2 concurrent workers with non-overlapping file ownership, per `AGENTS.md`). Shared contracts land in Milestone 1 before parallel UI/Offscreen/Content worktrees branch in Milestone 2; legacy deletions and `package.json` cleanup land together in Milestone 3.

### Target Files to Create, Modify, and Delete

#### Milestone 1 — Manifest & Shared Contracts (Sequential — Coordinator / 1 Owner)

1. **`wxt.config.ts`** (Modify)
   * **Type / Scope:** WXT Manifest Configuration
   * **Proposed Changes:** Add `"sidePanel"` and `"declarativeNetRequestWithHostAccess"` (for `src/shared/youtube-dnr.ts` stripping `Origin`/`Referer` on Innertube requests) to `manifest.permissions`, remove unused `"scripting"`, preserve `host_permissions: ["*://*.youtube.com/*"]`, add `action: { default_title: "YouTube AI Summaries" }`, register a `build:publicAssets` hook bundling local ONNX Runtime Web assets (`ort/ort-wasm-simd-threaded.asyncify.{mjs,wasm}` for `src/offscreen/onnx-runtime.ts`), and update `manifest.name` / `manifest.description` to describe the Side Panel queue instead of DevTools Console / Text.js.
   * **Rationale:** Required by Chrome and Edge MV3 to register `entrypoints/sidepanel/`, keep `chrome.action` defined after deleting `entrypoints/popup/`, call `chrome.sidePanel.setPanelBehavior`, strip extension origin headers on offscreen Innertube fetches, and serve local ONNX Runtime Web WASM/MJS assets under MV3 CSP.

2. **`src/shared/youtube-url.ts`** (Create)
   * **Type / Scope:** Shared URL Helper
   * **Proposed Changes:** Extract `extractVideoIdFromUrl(rawUrl: string): ParsedYouTubeUrl | null` (where `ParsedYouTubeUrl` is `{ videoId: string; isShorts: boolean; canonicalUrl: string }`; currently in `src/content/youtube-dom.ts:31-70`) and add `getThumbnailUrl(videoId: string): string` returning `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`.
   * **Rationale:** Allows `entrypoints/background.ts` and `src/sidepanel/` to parse video IDs and derive thumbnails without importing from `src/content/` or storing derived URLs in `chrome.storage.session`.

3. **`src/shared/types.ts`** (Modify)
   * **Type / Scope:** Shared TypeScript Contracts
   * **Proposed Changes:** Add `JobStage`, `FallbackInfo`, `QueueJob`, `SessionQueueState`, and `EnqueueStatus`. Remove `baitScore` from `AnalysisResult`, replace `usedBuiltInAI` with `fallback: FallbackInfo`, and narrow `transcriptSource` to `"youtube-captions" | "metadata-fallback"`. Add `maxSavedSummaries: number` to `ExtensionSettings`. Update `ExtensionMessage` union to include `UPDATE_CONTEXT_MENU`, `GET_VIDEO_METADATA`, `ENQUEUE_VIDEO`, `QUEUE_TOAST`, `DELETE_JOB`, `CLEAR_SESSION_QUEUE`, `RESET_SESSION_QUEUE`, `RUN_OFFSCREEN_ANALYSIS` (with `jobId`), `ANALYSIS_PROGRESS` (with `jobId` and `"fetching" | "analyzing"`), `ANALYSIS_RESULT` (with `jobId`), and `ANALYSIS_ERROR` (with `jobId`), removing legacy `ANALYZE_VIDEO`.
   * **Rationale:** Single source of truth landed before parallel Milestone 2 worktrees branch.

4. **`src/shared/storage.ts`** (Modify)
   * **Type / Scope:** Settings Persistence (`chrome.storage.sync`)
   * **Proposed Changes:** Extend `DEFAULT_SETTINGS` with `maxSavedSummaries: 100`. Clamp `maxSavedSummaries` to an integer in `1..500` inside `getSettings()` and `saveSettings()`.
   * **Rationale:** Ensures `maxSavedSummaries` is validated across all contexts.

5. **`src/shared/queue-store.ts`** (Create)
   * **Type / Scope:** Session Queue Store (`chrome.storage.session`)
   * **Proposed Changes:** Implement pure state helpers and `chrome.storage.session` wrappers (`ytAiSessionQueue`): `getSessionQueue()`, `enqueueJob(video)` (blocking active/ready duplicates, replacing failed duplicates), `activateJob(jobId)` (no-op unless no job is active and the target is `"queued"`; sets `activeJobId` and moves the job to `"fetching"`), exported constants `SESSION_QUEUE_STORAGE_KEY` and `EMPTY_SESSION_QUEUE`, `markJobStage(jobId, stage)` (no-op if `jobId !== activeJobId`), `completeJob(jobId, result, maxSavedSummaries)` (sets `completedAt`, calls `trimTerminalJobs`), `failJob(jobId, error, maxSavedSummaries)` (sets `completedAt`, calls `trimTerminalJobs`), `trimTerminalJobs(state, maxSavedSummaries)` (evicts oldest `ready`/`failed` by `completedAt`), `deleteTerminalJob(jobId)` (only deletes `ready`/`failed`), `clearSessionQueue()`, `getNextQueuedJob(state)`, and `getPendingCount(state)`.
   * **Rationale:** Isolates all queue invariants in one testable module.

6. **`src/shared/__tests__/queue-store.test.ts`** (Create)
   * **Type / Scope:** Unit Tests
   * **Proposed Changes:** Test FIFO ordering, duplicate-enqueue responses (`"queued"`, `"duplicate-queued"`, `"duplicate-ready"`), replacing failed duplicates, stale-`jobId` no-op guards, `trimTerminalJobs` eviction by `completedAt`, terminal-only delete, clear/reset, and `getPendingCount`.
   * **Rationale:** Verifies queue state transitions and invariants before wiring MV3 contexts.

7. **`src/shared/__tests__/storage.test.ts`** (Create)
   * **Type / Scope:** Unit Tests
   * **Proposed Changes:** Test `DEFAULT_SETTINGS` (`useBuiltInAI: false`, `maxSavedSummaries: 100`) and bounds clamping (`< 1`, `> 500`, non-integer values).
   * **Rationale:** Protects settings parsing from invalid user input.

#### Milestone 2A — Isolated Side Panel UI (Parallel Worker A)

8. **`entrypoints/sidepanel/index.html`** (Create)
   * **Type / Scope:** WXT Side Panel Entrypoint HTML
   * **Proposed Changes:** HTML host document mounting `entrypoints/sidepanel/main.tsx` with viewport meta sizing for narrow side panels.
   * **Rationale:** Registers the Side Panel entrypoint with WXT for Chrome and Edge builds.

9. **`entrypoints/sidepanel/main.tsx`** (Create)
   * **Type / Scope:** WXT Side Panel Entrypoint Bootstrap
   * **Proposed Changes:** Mount `SidePanelApp` from `../../src/sidepanel/SidePanelApp` via React 19 `createRoot`.
   * **Rationale:** Isolates Side Panel feature code under `src/sidepanel/`.

10. **`src/sidepanel/useSessionQueue.ts`** (Create)
    * **Type / Scope:** React State Hook
    * **Proposed Changes:** Read initial `SessionQueueState` from `chrome.storage.session`, subscribe to `chrome.storage.session.onChanged` for `ytAiSessionQueue` (read-only), and expose `deleteJob(jobId)` and `clearAll()` helpers that send `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to `entrypoints/background.ts`.
    * **Rationale:** Preserves single-writer ownership in Background while keeping the UI reactive.

11. **`src/sidepanel/SidePanelApp.tsx`** (Create)
    * **Type / Scope:** Side Panel Root Container
    * **Proposed Changes:** Scale typography with the active tab's zoom via `useTabZoom` (`rem` units). Manage Master/Detail view state (`selectedJobId: string | null`), bind `Alt+ArrowLeft` while Detail view is open to return to Master, and reset `selectedJobId` to `null` if the selected job is deleted or the session resets. Render sticky header (`AI Summaries`, `Clear`, `⚙️` calling `chrome.runtime.openOptionsPage()`), `MasterList`, or `DetailView`.
    * **Rationale:** Coordinates stack navigation, zoom scaling, and keyboard back navigation within a narrow pane.

12. **`src/sidepanel/MasterList.tsx`** (Create)
    * **Type / Scope:** Master Feed Component
    * **Proposed Changes:** Render empty state when no jobs exist, and a unified list ordered FIFO (`enqueuedAt` ascending). Active/queued items display live stage text (`Queued`, `Fetching captions…`, `Analyzing…`) without a delete button; terminal (`ready`/`failed`) items display derived thumbnail (`getThumbnailUrl` with `onError` placeholder, non-clickable), title (or `"YouTube video"` placeholder when empty), `open-jev` verdict badge (for `ready`, no numeric bait score) or failure message (for `failed`), compact fallback badge when fallback occurred, and per-item delete (`×`) button. Clicking a `"ready"` card selects it for Detail view.
    * **Rationale:** Shows progress and results in one list while enforcing NG3 (no cancellation of active/queued items).

13. **`src/sidepanel/DetailView.tsx`** (Create)
    * **Type / Scope:** Detail Reader Component
    * **Proposed Changes:** Render a unified sticky header wrapper containing the `← Back` / `⚙️` top bar and collapsible background-queue status strip (visible when active/queued jobs exist, hidden when idle; clicking returns to Master), non-clickable thumbnail (with `onError` placeholder), title, plain `"Open on YouTube ↗"` new-tab link (`target="_blank" rel="noopener noreferrer"`), verdict badge, per-video fallback notice banner listing `fallback.reasons` whenever fallback occurred, summary body (`directAnswer`), read-only (non-clickable) timeline list (`keyMoments`), and a floating bottom-left `← Back` button.
    * **Rationale:** Uses full panel width for summary text, keeps back navigation reachable while scrolled, and displays per-video fallback reasons.

14. **`src/sidepanel/__tests__/SidePanelApp.test.tsx`** (Create)
    * **Type / Scope:** Component Tests
    * **Proposed Changes:** Test Master list FIFO ordering and stage rendering, Master → Detail → Back navigation, background-queue strip conditional rendering, non-clickable thumbnail and read-only timeline, absence of numeric bait score, per-video fallback banner rendering, terminal-only delete (`DELETE_JOB`), Clear All (`CLEAR_SESSION_QUEUE`), and `⚙️` opening options.
    * **Rationale:** Verifies Side Panel state transitions, conditional rendering, and event handlers in `happy-dom`.

#### Milestone 2B — Offscreen Streaming & Fallback Provenance (Parallel Worker B)

15. **`src/offscreen/builtin-ai.ts`** (Modify)
    * **Type / Scope:** Browser Built-in AI Adapter
    * **Proposed Changes:** Update `synthesizeWithBuiltInAI` to return `{ text: string | null; reason?: string }`, preserving specific reasons (`"Browser Prompt API unavailable"`, `"Browser model download required"`, `"Browser model downloading"`, or runtime error message) instead of swallowing them into `null`.
    * **Rationale:** Supplies exact per-video fallback reasons to `pipeline.ts`.

16. **`src/offscreen/jev-scorer.ts`** (Modify)
    * **Type / Scope:** On-Device Verdict Scorer
    * **Proposed Changes:** Remove `baitLevel` from `jevInstance.decide()` and delete unused `score` import, `BAIT_SCALE_TO_SCORE`, and `fallbackBaitScore`. Return `{ verdict, verdictSource: "open-jev" | "fallback", fallbackReason?: string }`, including `verdictSource: "fallback"` when `decisions?.verdict?.choice` is falsy.
    * **Rationale:** Removes unused numeric bait scoring, reduces inference work, and exposes explicit `verdictSource` provenance.

17. **`src/offscreen/pipeline.ts`** (Modify)
    * **Type / Scope:** On-Device Analysis Pipeline
    * **Proposed Changes:** Remove unused `prefetchedSegments`/`prefetchedChapters` parameters and add optional `onProgress?: (stage: "fetching" | "analyzing") => void`. Emit `"fetching"` before `fetchYouTubeVideoData` and `"analyzing"` before Desert Ant / Built-in AI / `open-jev`. Build and return `fallback: FallbackInfo` (`summarySource`, `verdictSource`, `reasons`) without `baitScore`.
    * **Rationale:** Emits live stage progress and per-video fallback reasons while reusing existing caption/Desert Ant/Built-in AI modules.

18. **`entrypoints/offscreen/main.ts`** (Modify)
    * **Type / Scope:** Offscreen Worker Entrypoint
    * **Proposed Changes:** Keep `chrome.runtime.onMessage` handling `RUN_OFFSCREEN_ANALYSIS` with `jobId`. Pass an `onProgress` callback that sends fire-and-forget `ANALYSIS_PROGRESS` messages (`{ type: "ANALYSIS_PROGRESS", jobId, stage }`), then resolve `sendResponse` with `ANALYSIS_RESULT` or `ANALYSIS_ERROR` keyed by `jobId`.
    * **Rationale:** Streams both stage ticks while keeping `sendMessage` auto-rejection on offscreen crash.

19. **`src/offscreen/__tests__/pipeline-fallback.test.ts`** (Create)
    * **Type / Scope:** Unit Tests
    * **Proposed Changes:** Test `onProgress` stage sequence (`"fetching"` → `"analyzing"`), `FallbackInfo` reasons for disabled/unavailable Built-in AI, missing captions, and `open-jev` fallback (both throwing and falsy choice), and verify `baitScore` is omitted.
    * **Rationale:** Guards stage emission and per-video fallback accuracy.

#### Milestone 3A — Content Script Enqueue, Toast & Reload Guard (Parallel Worker A)

20. **`src/content/youtube-dom.ts`** (Modify)
    * **Type / Scope:** YouTube DOM Extraction
    * **Proposed Changes:** Re-export/use `extractVideoIdFromUrl` from `../shared/youtube-url`. Unconditionally remove `triggerAddToQueueOnCard`, `getCachedVideoCard`, and write-only `cachedCardElement` (simplifying `setCachedVideoTarget` to store metadata only).
    * **Rationale:** Removes unused Watch Queue automation and dead DOM references.

21. **`src/content/toast.ts`** (Create)
    * **Type / Scope:** In-Page Toast Notification
    * **Proposed Changes:** Render an auto-dismissing Shadow-DOM toast overlay (bottom-right, non-blocking) on `youtube.com` for `"queued"` (*"Queued for AI summary"*), `"duplicate-queued"` (*"Already in AI summary queue"*), and `"duplicate-ready"` (*"Summary already ready"*).
    * **Rationale:** Provides immediate feedback for silent queueing and duplicate protection without colliding with YouTube CSS.

22. **`entrypoints/youtube.content.ts`** (Modify)
    * **Type / Scope:** YouTube Content Script
    * **Proposed Changes:** Remove all `console-ui` imports, `latestResult`, `handleConsoleAction`, `YT_AI_CONSOLE_CMD` listener, and caption prefetch in `triggerAnalysis`. On 3-dot menu click, synchronously send `ENQUEUE_VIDEO` with `VideoMetadata` and display the matching toast from the response (`EnqueueStatus`). On startup, send `RESET_SESSION_QUEUE` only when `PerformanceNavigationTiming.type === "reload"` and `!location.pathname.startsWith("/watch")`. Listen for `QUEUE_TOAST` messages from background to show the same toast.
    * **Rationale:** Keeps enqueueing synchronous, prevents `/watch` tabs from wiping the homepage session, and removes DevTools Console coupling.

23. **`src/content/__tests__/youtube-dom.test.ts`** & **`src/content/__tests__/toast.test.ts`** (Modify / Create)
    * **Type / Scope:** Unit Tests
    * **Proposed Changes:** Remove any `triggerAddToQueueOnCard` assertions from `youtube-dom.test.ts`, and add `toast.test.ts` verifying Shadow-DOM toast rendering and status messages.
    * **Rationale:** Keeps content tests aligned with updated exports and verifies toast output.

#### Milestone 3B — Background Orchestration, Settings, Cleanup & Docs (Coordinator / 1 Owner)

24. **`entrypoints/background.ts`** (Modify)
    * **Type / Scope:** MV3 Background Service Worker
    * **Proposed Changes:**
      * Call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` on install and startup.
      * Create `yt-ai-insight-context-item` idempotently in `onInstalled` (`"🤖 AI: Summary (&X)"`), and format `🤖 ${menuLabel} (&X)` via `formatContextMenuTitle` when updating `menuLabel` on `UPDATE_CONTEXT_MENU`. Keep `lastContextVideo` in SW memory; on click, resolve `info.linkUrl` via `extractVideoIdFromUrl`, check `lastContextVideo` match first, otherwise query the clicked tab/frame via `GET_VIDEO_METADATA`, and fall back to empty `title: ""` (never the URL, so `pipeline.ts` / `completeJob` can recover `videoDetails.title`, while the Side Panel shows `"YouTube video"` in the meantime); silent no-op on non-video right-clicks.
      * Serialize all `chrome.storage.session` writes behind `writeChain`. Handle `ENQUEUE_VIDEO` (returning `true` for async `sendResponse`), `ANALYSIS_PROGRESS`, `DELETE_JOB`, `CLEAR_SESSION_QUEUE`, `RESET_SESSION_QUEUE`, and `chrome.storage.sync.onChanged` (calling `trimTerminalJobs`).
      * Guard offscreen execution with `isOffscreenRunning`, wrap `RUN_OFFSCREEN_ANALYSIS` in a bounded `Promise.race` timeout (`closeDocument()` on hang), reconcile orphaned `activeJobId` on SW startup, and update `chrome.action.setBadgeText` (`String(pendingCount)` or `""` when `0`) on startup and every transition.
      * Call `ensureYouTubeInnertubeHeaderRule()` (`src/shared/youtube-dnr.ts`) on startup to register the DNR header-stripping rule.
      * If persisting the enqueue write fails, respond to `ENQUEUE_VIDEO` with `{ error: string }` (no `status`) so the content script shows no success toast.
    * **Rationale:** Central single-writer coordinator for queueing, badge state, fault isolation, and context-menu integration.

25. **`src/options/SettingsPanel.tsx`** (Modify)
    * **Type / Scope:** Extension Configuration Page (`⚙️`)
    * **Proposed Changes:** Add a numeric input control for `maxSavedSummaries` (default `100`, min `1`, max `500`) alongside `useBuiltInAI`, saving via `saveSettings()` with saved-confirmation feedback.
    * **Rationale:** Exposes every configurable option on the `⚙️` Settings page.

26. **`src/options/__tests__/SettingsPanel.test.tsx`** (Modify)
    * **Type / Scope:** Component Tests
    * **Proposed Changes:** Remove the `setToolbarPopupWidth` import from deleted `../popup-layout`, narrow the viewport test to `["options", "sidepanel"]`, delete the two popup-width tests reading `entrypoints/popup/index.html`, and add tests verifying `maxSavedSummaries` initial render (`100`), clamping, and persistence via `saveSettings()`.
    * **Rationale:** Prevents broken imports/`ENOENT` failures after deleting popup files and verifies the new setting.

27. **`package.json`** (Modify)
    * **Type / Scope:** Package Dependencies & Metadata
    * **Proposed Changes:** Remove `@textjs/core` and `@textjs/react` from `dependencies` alongside Item 28's deletion of `src/content/console-ui/`, and update `description` to remove DevTools Console / Text.js references.
    * **Rationale:** Eliminates dead dependencies without breaking intermediate typecheck/test runs.

28. **Files to Delete (Complete DevTools & Popup Removal):**
    * `src/content/console-ui/M3Card.tsx` (Delete) — Replaced by `src/sidepanel/`.
    * `src/content/console-ui/render.tsx` (Delete) — Replaced by `src/sidepanel/`.
    * `src/content/console-ui/theme.ts` (Delete) — Replaced by `src/sidepanel/`.
    * `src/content/console-ui/README.md` (Delete) — Obsolete module documentation.
    * `src/content/console-ui/__tests__/keyboard.test.ts` (Delete) — Tests deleted console UI.
    * `entrypoints/ytai-main.content.ts` (Delete) — DevTools `window.ytai.*` bridge removed.
    * `entrypoints/popup/index.html` (Delete) — Replaced by `openPanelOnActionClick: true`.
    * `entrypoints/popup/main.tsx` (Delete) — Replaced by Side Panel + `⚙️` Options page.
    * `entrypoints/popup/README.md` (Delete) — Obsolete popup documentation.
    * `src/options/popup-layout.ts` (Delete) — Only used by removed popup entrypoint.

29. **Documentation Updates:**
    * `README.md`, `src/README.md`, `entrypoints/README.md`, `entrypoints/offscreen/README.md`, `src/content/README.md`, `src/options/README.md`, `src/shared/README.md`, `src/offscreen/README.md` (Modify) — Update module maps, offscreen message protocol docs, and remove DevTools Console / Popup references; create `src/sidepanel/README.md` and `entrypoints/sidepanel/README.md`.
    * `docs/specs/video-type-aware-insights/tasks.md` (Modify) — Note that Tasks 5.1–5.2 (DevTools console card rendering and `ytai.jump`) are superseded by this Side Panel design, and record the R6.4 and R7.4 overrides.

30. **Additional Files Delivered (not in the original plan):**
    * `src/sidepanel/useTabZoom.ts` (Create) — Scales Side Panel `rem` typography with the active tab's zoom.
    * `src/shared/youtube-dnr.ts` + `src/shared/__tests__/youtube-dnr.test.ts` (Create) — DNR rule stripping `Origin`/`Referer` on Innertube `/youtubei/v1/player` requests.
    * `src/offscreen/onnx-runtime.ts` + `src/offscreen/__tests__/onnx-runtime.test.ts` (Create) — Points ONNX Runtime Web at bundled extension assets.
    * `entrypoints/__tests__/background.test.ts` (Create) — Background orchestration tests.

### Verification Plan

* **Compilation & Cross-Browser Builds:**
  * `bun run typecheck` (`tsc --noEmit`) — exits with code `0` and zero TypeScript errors.
  * `bun run build` — exits with code `0`; generated Chrome `manifest.json` contains `"sidePanel"` permission, `"action"` key, `sidepanel.html`, and no `"scripting"` permission or `popup.html`.
  * `bun run build:edge` — exits with code `0`; generated Edge `manifest.json` contains `"sidePanel"` permission, `"action"` key, and `sidepanel.html`.
* **Unit & Component Tests:**
  * `bun run test` — exits with code `0`; all existing tests plus `queue-store.test.ts`, `storage.test.ts`, `pipeline-fallback.test.ts`, `SidePanelApp.test.tsx`, `toast.test.ts`, and updated `SettingsPanel.test.tsx` and `youtube-dom.test.ts` pass.
* **Manual Chrome & Edge Runtime Verification (Both Browsers Separately):**
  * Load unpacked builds in Chrome and Edge.
  * Verify offscreen caption fetching (`fetchYouTubeVideoData`) from the extension offscreen origin on real YouTube videos (confirming either timed captions or explicit `metadata-fallback` with `FallbackInfo.reasons`).
  * Verify CUJ 1: Queue 3 videos via both 3-dot (`⋮`) menu and right-click (`🤖`) context menu; confirm status-specific in-page toasts on enqueue and duplicate re-enqueue; confirm toolbar badge updates; confirm Side Panel does not auto-open.
  * Verify CUJ 2: Click toolbar icon to open Side Panel directly; verify sequential `Queued` → `Fetching captions` → `Analyzing` → `Ready` updates; click completed card to verify Detail view, collapsible sticky queue strip, non-clickable thumbnail, read-only timeline, and new-tab link (confirming opening or reloading a `/watch` tab does not wipe the Side Panel).
  * Verify CUJ 3: Confirm compact fallback badge on Master card and detailed fallback reason banner in Detail view when Built-in AI is off/unavailable or `open-jev` falls back, and confirm no numeric bait score appears anywhere.
  * Verify CUJ 4: Click `⚙️` in Side Panel header, lower `maxSavedSummaries`, verify immediate eviction in the Side Panel, reload `https://www.youtube.com/`, and confirm `chrome.storage.session` empties, the Side Panel renders its empty state, and the toolbar badge clears.
  * Inspect DevTools Network tab in offscreen/background to confirm zero external AI inference API calls.
