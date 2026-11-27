# Side Panel

## Overview
Provides the isolated React Master/Detail Side Panel UI (`SidePanelApp`) that subscribes read-only to `chrome.storage.session` (`ytAiSessionQueue`), renders live sequential queue stages alongside completed/failed summaries, and dispatches `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to the background service worker.

## Interface
- `useSessionQueue` (`[useSessionQueue.ts:useSessionQueue]`): React hook reading initial `SessionQueueState`, subscribing to `chrome.storage.session.onChanged`, and exposing `deleteJob(jobId)` and `clearAll()`.
- `SidePanelApp` (`[SidePanelApp.tsx:SidePanelApp]`): Root container managing Master/Detail stack navigation (`selectedJobId`), sticky header (`AI Summaries`, `Clear`, `⚙️` opening Options), and automatic reset to Master when the selected job disappears.
- `MasterList` (`[MasterList.tsx:MasterList]`): Unified FIFO feed ordered by `enqueuedAt` ascending, showing live stage labels for queued/active jobs (no delete button) and thumbnails, verdicts (no bait score), compact fallback badges, failure errors, and delete (`×`) buttons for terminal jobs.
- `DetailView` (`[DetailView.tsx:DetailView]`): Detail reader with sticky `← Back` + `⚙️` header, collapsible sticky background-queue strip (hidden when idle), non-clickable thumbnail with `onError` placeholder, plain `"Open on YouTube ↗"` link, verdict badge, per-video fallback reason banner, summary text, and read-only timeline.

## Invariants
- Single-writer boundary: `useSessionQueue` never writes directly to `chrome.storage.session`; all mutations go through `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to `entrypoints/background.ts`.
- Terminal-only deletion: Active/queued items never render a delete control.
- Derived thumbnails: Thumbnails are derived at render time via `getThumbnailUrl(video.videoId)` with an `onError` placeholder fallback.

## Verification
- Run: `bun run test`
