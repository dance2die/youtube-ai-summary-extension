# Content

## Overview
Integrates the extension into YouTube pages by extracting video card metadata from the DOM, caching the active video metadata, injecting the dynamic AI action item into YouTube's native 3-dot popup menu, and displaying Shadow-DOM queue/duplicate toast notifications.

## Interface
- `injectIntoYouTubePopupMenu` (`[menu-injector.ts:injectIntoYouTubePopupMenu]`): Injects `#yt-ai-insight-menu-item` into classic (`tp-yt-paper-listbox`) or modern (`yt-list-view-model`) YouTube popup menus; returns `true` on success.
- `observeYouTubeThreeDotMenu` (`[menu-injector.ts:observeYouTubeThreeDotMenu]`): Attaches a capturing document `click` listener and a `MutationObserver` on `document.body` to inject the AI menu item into visible menus.
- `VIDEO_CARD_SELECTOR` (`[youtube-dom.ts:VIDEO_CARD_SELECTOR]`): CSS selector matching YouTube video and Shorts card renderers.
- `getCachedVideoMetadata` / `setCachedVideoTarget` (`[youtube-dom.ts:getCachedVideoMetadata]`, `[youtube-dom.ts:setCachedVideoTarget]`): Accessors for the cached active `VideoMetadata`.
- `extractVideoIdFromUrl` (`[youtube-dom.ts:extractVideoIdFromUrl]`): Re-exported from `src/shared/youtube-url.ts`; parses `/shorts/<id>`, `/watch?v=<id>`, and `youtu.be/<id>` URLs into `{ videoId, isShorts, canonicalUrl } | null`.
- `extractVideoMetadataFromElement` (`[youtube-dom.ts:extractVideoMetadataFromElement]`): Extracts `{ card, metadata } | null` from a YouTube card element or descendant.
- `findVideoMetadataById` (`[youtube-dom.ts:findVideoMetadataById]`): Checks cached metadata first, then scans page anchors linking to `videoId` (validated against `VIDEO_ID_PATTERN`) to resolve `VideoMetadata | null`.
- `TOAST_HOST_ID` / `TOAST_DURATION_MS` / `getToastMessage` / `dismissQueueToast` / `showQueueToast` (`[toast.ts]`): Constants, status label lookup, dismissal helper, and renderer for an auto-dismissing Shadow-DOM toast overlay (bottom-right, non-blocking) for `"queued"`, `"duplicate-queued"`, and `"duplicate-ready"` statuses.
- `YOUTUBE_QUEUE_REQUEST_EVENT` / `YOUTUBE_QUEUE_RESPONSE_EVENT` / `CLOSE_YOUTUBE_DROPDOWN_EVENT` / `buildAddToQueueCommand` / `dispatchAddToQueueOnYtdApp` / `registerYouTubeQueueBridge` (`[youtube-queue-bridge.ts]`): MAIN-world bridge (zero `chrome.*` imports) dispatching YouTube's native `addToPlaylistCommand` (`PLAYLIST_EDIT_LIST_TYPE_QUEUE`) on `<ytd-app>` and closing Polymer `tp-yt-iron-dropdown` menus on `CLOSE_YOUTUBE_DROPDOWN_EVENT`.
- `requestAddToYouTubeQueue` (`[youtube-queue-client.ts:requestAddToYouTubeQueue]`): Isolated-world client sending correlated `CustomEvent` requests to the MAIN-world Watch Queue bridge with a 3-second timeout and normalized `AddToYouTubeQueueResponse`.
- `fetchYouTubeTranscriptFromTab` (`[youtube-transcript.ts:fetchYouTubeTranscriptFromTab]`): Fetches YouTube video transcripts and chapters from within an active YouTube tab via YouTube's same-origin `get_panel` endpoint, delegating parsing to `src/shared/youtube-transcript-parser.ts`.

## Invariants
- Idempotent per-video injection: `injectIntoYouTubePopupMenu` deduplicates by `#yt-ai-insight-menu-item` and `data-video-id`, returning `true` without duplicating for the same video and replacing stale items when `videoId` changes (`[menu-injector.ts:INJECTED_ITEM_ID]`, `[menu-injector.ts:injectIntoYouTubePopupMenu]`).
- Complete extraction requirement: `extractVideoMetadataFromElement` returns `null` unless a matching card, parseable video URL, and non-empty title are all found (`[youtube-dom.ts:extractVideoMetadataFromElement]`).
- Canonical URL normalization: `extractVideoIdFromUrl` always outputs `https://www.youtube.com/shorts/<id>` for Shorts and `https://www.youtube.com/watch?v=<id>` for watch/`youtu.be` URLs (`[src/shared/youtube-url.ts:extractVideoIdFromUrl]`).
- Single active toast: `showQueueToast` calls `dismissQueueToast()` before mounting `#yt-ai-queue-toast-host` so at most one toast overlay exists at a time (`[toast.ts:showQueueToast]`, `[toast.ts:dismissQueueToast]`).

## Side Effects
- Mutates YouTube DOM by appending/removing `#yt-ai-insight-menu-item`, closing `tp-yt-iron-dropdown` via `.close()` or by clicking/hiding `tp-yt-iron-overlay-backdrop[opened]` and hiding the dropdown with `aria-hidden="true"`, relaxing Polymer's `max-height`/`max-width` caps on classic `ytd-menu-popup-renderer` / `tp-yt-iron-dropdown` and setting `overflowX = "hidden"` on the listbox (`relaxPopupSizeConstraints`), and clearing `overflow` styles on `document.documentElement` and `document.body` (`[menu-injector.ts:injectIntoYouTubePopupMenu]`).
- Registers a global capturing `document` click listener, schedules `setTimeout` retries at `30ms`, `100ms`, and `250ms`, and starts a `MutationObserver` on `document.body` (`[menu-injector.ts:observeYouTubeThreeDotMenu]`).
- Mutates module-level `cachedVideoMetadata` state (`[youtube-dom.ts:setCachedVideoTarget]`).
- Mounts and auto-dismisses a Shadow-DOM toast overlay in `document.body` (`[toast.ts:showQueueToast]`).

## Verification
- Run: `bun run test`
