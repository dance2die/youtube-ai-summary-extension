# Side Panel

## Overview
Provides the isolated React Master/Detail Side Panel UI (`SidePanelApp`) that subscribes read-only to `chrome.storage.session` (`ytAiSessionQueue`), renders live sequential queue stages alongside completed/failed summaries, and dispatches `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to the background service worker.

## Interface
- `UseSessionQueueResult` / `useSessionQueue` (`[useSessionQueue.ts:useSessionQueue]`): React hook reading initial `SessionQueueState`, subscribing to `chrome.storage.session.onChanged`, and exposing `deleteJob(jobId)` and `clearAll()`.
- `SidePanelApp` (`[SidePanelApp.tsx:SidePanelApp]`): Root container managing Master/Detail stack navigation (`selectedJobId`), sticky header (`AI Summaries`, `Clear`, `⚙️` opening Options), and automatic reset to Master when the selected job disappears.
- `MasterListProps` / `MasterList` / `isPendingStage` / `getStageLabel` / `hasFallback` / `VerdictBadge` / `VideoThumbnail` (`[MasterList.tsx]`): Unified FIFO feed ordered by `enqueuedAt` ascending, plus shared stage/fallback helpers and badge/thumbnail components showing live stage labels for queued/active jobs (no delete button) and thumbnails, verdicts (no bait score), compact fallback badges, failure errors, and delete (`×`) buttons for terminal jobs.
- `DetailViewProps` / `DetailView` (`[DetailView.tsx:DetailView]`): Detail reader with sticky `← Back` + `⚙️` header, clickable sticky background-queue strip (returns to Master; hidden when idle), non-clickable thumbnail with `onError` placeholder, plain `"Open on YouTube ↗"` link, verdict badge, per-video fallback reason banner, summary text, and read-only timeline.

## Invariants
- Single-writer boundary: `useSessionQueue` never writes directly to `chrome.storage.session`; all mutations go through `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to `entrypoints/background.ts`.
- Terminal-only deletion: Active/queued items never render a delete control.
- Derived thumbnails: Thumbnails are derived at render time via `getThumbnailUrl(video.videoId)` with an `onError` placeholder fallback.

## Side Effects
- Subscribes to `chrome.storage.session.onChanged` and reads `ytAiSessionQueue` on mount (`[useSessionQueue.ts:useSessionQueue]`).
- Sends `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages via `chrome.runtime.sendMessage` (`[useSessionQueue.ts:useSessionQueue]`) and opens the Options page via `chrome.runtime.openOptionsPage()` (`[SidePanelApp.tsx:SidePanelApp]`).

## Verification
- Run: `bun run test`
