# Side Panel

## Overview
Provides the isolated React Master/Detail Side Panel UI (`SidePanelApp`) that subscribes read-only to `chrome.storage.session` (`ytAiSessionQueue`), renders live sequential queue stages alongside completed/failed summaries, and dispatches `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to the background service worker.

## Interface
- `UseSessionQueueResult` / `useSessionQueue` (`[useSessionQueue.ts:useSessionQueue]`): React hook reading initial `SessionQueueState`, subscribing to `chrome.storage.session.onChanged`, and exposing `deleteJob(jobId)` and `clearAll()`.
- `computeRelativeZoomPercent` / `useTabZoom` (`[useTabZoom.ts]`): Clamps `tabZoom / defaultZoomFactor` to `0.75..2.0` (returning a percentage string) and syncs `document.documentElement.style.fontSize` to the active tab's relative zoom via `chrome.tabs.getZoom`, `getZoomSettings`, `onZoomChange`, and `onActivated`.
- `SidePanelApp` (`[SidePanelApp.tsx:SidePanelApp]`): Root container calling `useTabZoom()`, managing Master/Detail stack navigation (`selectedJobId`), handling `Alt+ArrowLeft` while Detail view is open to return to Master view, rendering the sticky header (`AI Summaries`, `Clear`, `⚙️` opening Options), and automatically resetting to Master when the selected job disappears.
- `MasterListProps` / `MasterList` / `isPendingStage` / `getStageLabel` / `getDisplayTitle` / `hasFallback` / `VerdictBadge` / `VideoThumbnail` (`[MasterList.tsx]`): Unified FIFO feed ordered by `enqueuedAt` ascending, plus shared stage/fallback helpers (`getDisplayTitle` returns `video.title.trim() || "YouTube video"` when title is unknown) and badge/thumbnail components showing live stage labels for queued/active jobs (no delete button) and thumbnails, verdicts (no bait score), compact fallback badges, failure errors, and delete (`×`) buttons for terminal jobs.
- `DetailViewProps` / `DetailView` (`[DetailView.tsx:DetailView]`): Detail reader with a unified sticky header wrapper containing `<header>` (`← Back` + `⚙️`) and the clickable background-queue strip (returns to Master; hidden when idle), `rem`-based typography, `getDisplayTitle`, non-clickable thumbnail with `onError` placeholder, plain `"Open on YouTube ↗"` link, verdict badge, per-video fallback reason banner, summary text, read-only timeline, and a floating bottom-left `← Back` button (`detail-floating-back-button`) with `paddingBottom: 64` clearance on `<main>`.

## Invariants
- Single-writer boundary: `useSessionQueue` never writes directly to `chrome.storage.session`; all mutations go through `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to `entrypoints/background.ts`.
- Terminal-only deletion: Active/queued items never render a delete control.
- Derived thumbnails: Thumbnails are derived at render time via `getThumbnailUrl(video.videoId)` with an `onError` placeholder fallback.

## Side Effects
- Subscribes to `chrome.storage.session.onChanged` and reads `ytAiSessionQueue` on mount (`[useSessionQueue.ts:useSessionQueue]`).
- Subscribes to `chrome.tabs.onZoomChange` and `chrome.tabs.onActivated`, and mutates `document.documentElement.style.fontSize` (`[useTabZoom.ts:useTabZoom]`).
- Registers a `document` `keydown` listener for `Alt+ArrowLeft` while Detail view is open (`[SidePanelApp.tsx:SidePanelApp]`).
- Sends `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages via `chrome.runtime.sendMessage` (`[useSessionQueue.ts:useSessionQueue]`) and opens the Options page via `chrome.runtime.openOptionsPage()` (`[SidePanelApp.tsx:SidePanelApp]`).

## Verification
- Run: `bun run test`
