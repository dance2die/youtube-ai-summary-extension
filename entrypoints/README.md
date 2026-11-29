# entrypoints

## Overview
WXT extension entrypoints coordinating the Chrome/Edge background service worker, isolated-world YouTube content script, and child HTML/UI entrypoints for the offscreen worker, Side Panel, and Options page.

## Interface
- `[background.ts:BackgroundOptions]` / `[background.ts:formatContextMenuTitle]` / `[background.ts:registerBackgroundListeners]` / `[background.ts:default]` — WXT background service worker entrypoint (`defineBackground`) configuring `openPanelOnActionClick: true`, installing the YouTube Innertube DNR rule (`ensureYouTubeInnertubeHeaderRule`), managing the `🤖` YouTube context menu (`MENU_ID`, formatted as `🤖 ${menuLabel} (&X)` via `formatContextMenuTitle`), querying clicked tabs/frames via `GET_VIDEO_METADATA` on context-menu click, prefetching same-origin transcripts from open YouTube tabs (`prefetchTranscriptFromYouTubeTab` → `FETCH_YOUTUBE_TRANSCRIPT`), serializing all `chrome.storage.session` queue writes via `writeChain`, running 1-at-a-time offscreen jobs with a 120s watchdog timeout (`DEFAULT_JOB_TIMEOUT_MS`), updating the toolbar badge (text and colors), and trimming terminal jobs on `chrome.storage.sync.onChanged`.
- `[youtube.content.ts:shouldResetSessionOnLoad]` / `[youtube.content.ts:default]` — Isolated-world WXT content script entrypoint (`defineContentScript` matching `*://*.youtube.com/*`) tracking hovered/right-clicked video cards, injecting the 3-dot menu item, sending `ENQUEUE_VIDEO`, rendering `QUEUE_TOAST` notifications, answering `GET_VIDEO_METADATA` (via `findVideoMetadataById`), `ADD_TO_YOUTUBE_QUEUE` (via `requestAddToYouTubeQueue`), and `FETCH_YOUTUBE_TRANSCRIPT` (via `fetchYouTubeTranscriptFromTab`), and sending `RESET_SESSION_QUEUE` on non-`/watch` reloads.
- `[youtube-queue-bridge.content.ts:default]` — MAIN-world WXT content script entrypoint (`defineContentScript` matching `*://*.youtube.com/*`, `world: "MAIN"`, `runAt: "document_idle"`) registering `registerYouTubeQueueBridge()` to dispatch YouTube Watch Queue commands on `<ytd-app>` and close Polymer dropdowns in MAIN world.
- [offscreen](./offscreen/README.md) — Offscreen document entrypoint executing `RUN_OFFSCREEN_ANALYSIS` requests via `analyzeVideoPipeline` and emitting `ANALYSIS_PROGRESS` stage ticks.
- [sidepanel](./sidepanel/README.md) — Side Panel entrypoint mounting `SidePanelApp`.
- [options](./options/README.md) — Extension options page entrypoint mounting `SettingsPanel`.

## Invariants
- `[background.ts:ensureOffscreenDocument]` — Checks `chrome.runtime.getContexts` for an existing `OFFSCREEN_DOCUMENT` at `offscreen.html` before calling `chrome.offscreen.createDocument`, and returns early if `chrome.offscreen` is unavailable.
- `[background.ts:registerBackgroundListeners]` — Sole writer to `chrome.storage.session` (`ytAiSessionQueue`) via `writeChain`; enforces 1-at-a-time execution via `isOffscreenRunning`; reconciles orphaned `activeJobId` on SW startup.
- `[background.ts:chrome.contextMenus.onClicked]` — Resolves `info.linkUrl` via `extractVideoIdFromUrl`, checking a matching `lastContextVideo` first, otherwise querying the clicked tab/frame via `GET_VIDEO_METADATA`, and falling back to empty `title: ""` (never using the URL) so the offscreen pipeline can recover the real title from YouTube's player response; silently no-ops when neither `info.linkUrl` nor `lastContextVideo` yields a valid video.
- `[youtube.content.ts:updateActiveCardFromTarget]` — Skips redundant non-immediate `UPDATE_CONTEXT_MENU` messages when `prev?.videoId === extracted.metadata.videoId`, and debounces non-immediate updates by 40ms via `hoverTimer`.
- `[youtube.content.ts:shouldResetSessionOnLoad]` — Returns `true` (triggering `RESET_SESSION_QUEUE` in `[youtube.content.ts:main]`) only when `PerformanceNavigationTiming.type === "reload"` and `!pathname.startsWith("/watch")`.

## Side Effects
- `[background.ts:chrome.runtime.onInstalled]` / `[background.ts:chrome.runtime.onStartup]` — Enables `openPanelOnActionClick: true`, idempotently creates the `yt-ai-insight-context-item` (`🤖 AI: Summary (&X)`) context menu item for `*://*.youtube.com/*` on install, and reconciles orphaned jobs on startup and initial listener registration.
- `[background.ts:ensureOffscreenDocument]` — Creates a Chrome offscreen document (`offscreen.html`) with reason `chrome.offscreen.Reason.WORKERS` (and closes it on watchdog timeout).
- `[background.ts:registerBackgroundListeners]` — Calls `ensureYouTubeInnertubeHeaderRule()` (`declarativeNetRequest.updateDynamicRules`) on registration, persists `ytAiSessionQueue` in `chrome.storage.session`, updates `chrome.action.setBadgeText`, updates the `🤖` (`&X`) context menu title, and sends `GET_VIDEO_METADATA` / `QUEUE_TOAST` messages to YouTube tabs.
- `[youtube.content.ts:main]` — Attaches capture-phase DOM listeners (`pointerenter`, `pointerdown`, `contextmenu`), starts 3-dot menu observation via `observeYouTubeThreeDotMenu`, attaches `chrome.runtime.onMessage` listener for `QUEUE_TOAST` and `GET_VIDEO_METADATA`, and displays Shadow-DOM toast notifications.

## Verification
- Run: `bun run test`
