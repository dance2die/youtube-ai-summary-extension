# Side Panel

## Overview
Provides the isolated single-view React Accordion Queue Side Panel UI (`SidePanelApp`) that subscribes read-only to `chrome.storage.session` (`ytAiSessionQueue`) and `chrome.storage.sync` (`ytAiExtensionSettings`), renders live sequential queue stages alongside expandable `ready` and `failed` summary cards, and dispatches `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to the background service worker.

## Interface
- `UseSessionQueueResult` / `useSessionQueue` (`[useSessionQueue.ts:useSessionQueue]`): React hook reading initial `SessionQueueState`, subscribing to `chrome.storage.session.onChanged`, and exposing `deleteJob(jobId)` and `clearAll()`.
- `useExtensionSettings` (`[useExtensionSettings.ts:useExtensionSettings]`): React hook reading `ExtensionSettings` on mount and subscribing to `chrome.storage.sync.onChanged` for live updates (such as `allowMultiExpand` and `autoExpandNextOnDelete`) via shared `normalizeSettings`, falling back safely to `DEFAULT_SETTINGS` when `chrome.storage.sync` is absent.
- `computeRelativeZoomPercent` / `useTabZoom` (`[useTabZoom.ts]`): Clamps `tabZoom / defaultZoomFactor` to `0.75..2.0` (returning a percentage string) and syncs `document.documentElement.style.fontSize` to the active tab's relative zoom via `chrome.tabs.getZoom`, `getZoomSettings`, `onZoomChange`, and `onActivated`.
- `useActiveYouTubeTab` (`[useActiveYouTubeTab.ts:useActiveYouTubeTab]`): Tracks the active tab in the Side Panel's window (`chrome.tabs.query`, `onActivated`, `onUpdated`) to gate each expanded card's `"Add to queue"` button to `www.youtube.com` / `youtube.com` tabs.
- `describeFallback` (`[fallback-copy.ts:describeFallback]`): Maps raw `FallbackInfo` reasons into categorized user-friendly headline/items and an optional `"Open Settings →"` link flag for `QueueCard`.
- Shared presentation primitives & queue helpers (`[queue-primitives.tsx]`): `sortQueueJobs` (ascending `enqueuedAt` with `jobId` tie-breaker), `isReadyJob`, `getAutoExpandCandidates`, `isPendingStage`, `getStageLabel`, `getDisplayTitle`, `hasFallback`, `VerdictBadge`, `FailedBadge`, `VideoThumbnail` (supporting fixed dimensions or responsive `aspectRatio: "16 / 9"`), and monochrome inline SVG icons (`ChevronIcon`, `TrashIcon`, `HourglassIcon`, `SettingsIcon`).
- `PendingStatusStrip` (`[PendingStatusStrip.tsx:PendingStatusStrip]`): Sticky blue status bar rendered inside the shared sticky header wrapper whenever pending jobs exist; clicking scrolls the active pending card into view.
- `QueueCard` (`[QueueCard.tsx:QueueCard]`): Renders non-expandable pending cards (with top-right trashcan SVG delete) and WAI-ARIA expandable `ready` / `failed` accordion cards with stretched-trigger clickability, synchronized top `"Add to queue"` and footer `"Queue"` async state (`idle`/`adding`/`added`/`error`) with single-alert source-aware error placement (top or directly below footer), slim top bar (`Badge` + bordered `⌃` collapse), clean 16:9 thumbnail, full title + YouTube actions, Summary/Timeline or error callout, 3-column `[⌃ Collapse] | [Queue] | [🗑]` footer (disabling delete while `adding`), and `Escape` key collapse.
- `MasterList` (`[MasterList.tsx:MasterList]`): Renders the empty state or FIFO-ordered list of `QueueCard` items via `sortQueueJobs`.
- `SidePanelApp` (`[SidePanelApp.tsx:SidePanelApp]`): Root controller calling `useTabZoom()`, `useActiveYouTubeTab()`, `useExtensionSettings()`, and `useSessionQueue()`; manages `expandedJobIds` (single-open default or live multi-open), unified pre-paint post-delete reconciliation (`useLayoutEffect`: stale ID pruning, auto-expanding the next `ready` card below or nearest `ready` above when `autoExpandNextOnDelete` is enabled in single-expand mode, sticky-header scroll clearance honoring `prefers-reduced-motion`, `{ preventScroll: true }` trigger focus, and fallback focus restoration), single-open scroll-anchor compensation, and the shared sticky `<header>` + `<PendingStatusStrip />` wrapper.
- Interactive stylesheet (`[sidepanel.css]`): CSS Grid accordion disclosure transitions (`180ms`), chevron rotation, stretched trigger overlay, hover/focus/danger button styles, pulsing dot animation, and `prefers-reduced-motion: reduce` overrides.

## Invariants
- Single-writer boundary: `useSessionQueue` never writes directly to `chrome.storage.session`; all mutations go through `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages to `entrypoints/background.ts`.
- Any-stage deletion: Pending (`queued`, `fetching`, `analyzing`), `ready`, and `failed` cards all allow individual removal via `DELETE_JOB`.
- Derived thumbnails & `rem` typography: Thumbnails are derived at render time via `getThumbnailUrl(video.videoId)` with an `onError` placeholder fallback; all inline `fontSize` declarations use `rem` units for `useTabZoom` parity.

## Side Effects
- Subscribes to `chrome.storage.session.onChanged` (`[useSessionQueue.ts:useSessionQueue]`) and `chrome.storage.sync.onChanged` (`[useExtensionSettings.ts:useExtensionSettings]`).
- Subscribes to `chrome.tabs.onZoomChange`, `chrome.tabs.onActivated`, and `chrome.tabs.onUpdated`, and mutates `document.documentElement.style.fontSize` (`[useTabZoom.ts]`, `[useActiveYouTubeTab.ts]`).
- Sends `DELETE_JOB` and `CLEAR_SESSION_QUEUE` messages via `chrome.runtime.sendMessage`, `ADD_TO_YOUTUBE_QUEUE` via `chrome.tabs.sendMessage`, and opens the Options page via `chrome.runtime.openOptionsPage()`.

## Verification
- Run: `bun run test`
