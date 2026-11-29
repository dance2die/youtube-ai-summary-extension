# Side Panel Detail View: Add to YouTube Watch Queue

* **Author:** Sung
* **Status:** Approved
* **Date:** 2026-11-27

--------------------------------------------------------------------------------

## Overview

This design adds an **"Add to queue"** action directly above **"Open on YouTube ↗"** in the Side Panel Detail view (`src/sidepanel/DetailView.tsx`). When the user's active browser tab is on `youtube.com`, clicking **"Add to queue"** emulates YouTube's native "Add to queue" (miniplayer Watch Queue) for the currently viewed summary's video—creating a new Watch Queue starting with that video when the queue is empty, or appending it to the existing Watch Queue when one is already active. When the active tab is not on `youtube.com`, the button remains visible in a disabled state with an explanatory tooltip so the layout stays stable and the feature remains discoverable.

### Explicit Override of Prior Design (`docs/designs/side-panel-queue.md`)

This feature intentionally **supersedes** the following decisions in [side-panel-queue.md](./side-panel-queue.md) for the Side Panel Detail view:

* **Supersedes NG5 (partial):** `side-panel-queue.md` NG5 excluded YouTube Watch Queue integration, Copy action, and clickable thumbnails/timestamps. This design **restores YouTube Watch Queue integration** exclusively via an explicit **"Add to queue"** button in `DetailView.tsx`. Thumbnails and timeline timestamps remain non-clickable, and no Copy action or `ytai.jump()` seeking is added.
* **Supersedes Alternative C:** `side-panel-queue.md` Alternative C rejected Watch Queue integration because the legacy `triggerAddToQueueOnCard` approach required a live DOM video card on the page. This design solves off-page queuing by dispatching YouTube's internal `addToPlaylistCommand` (`PLAYLIST_EDIT_LIST_TYPE_QUEUE`) directly on `<ytd-app>` via a minimal MAIN-world bridge, with zero dependency on whether the video's card is still rendered in the DOM.

All other invariants from `AGENTS.md` and `docs/designs/side-panel-queue.md` remain unchanged: Chrome + Edge MV3 parity, single-writer `chrome.storage.session` ownership in `entrypoints/background.ts`, on-device-only inference (no external AI APIs), and strict TDD.

--------------------------------------------------------------------------------

## The Problem

Today, after reading a completed summary in the Side Panel Detail view (`src/sidepanel/DetailView.tsx`), a viewer who decides they want to watch the video has only one action: **"Open on YouTube ↗"**, which opens a brand-new browser tab.

This breaks the browsing workflow for viewers who queue several summaries from the YouTube homepage:

1. **Tab proliferation:** Opening 4–5 interesting videos from summaries spawns 4–5 separate `/watch` tabs instead of feeding YouTube's built-in miniplayer Watch Queue.
2. **Card no longer in DOM:** By the time an offscreen summary finishes, the viewer has often scrolled past the original card, navigated to another YouTube page (e.g., search results, channel page, or another `/watch` page), or collapsed the feed. Legacy DOM card-click automation (`triggerAddToQueueOnCard`) fails whenever the card is not mounted.
3. **Cross-tab ambiguity:** The Side Panel stays open as the user switches between tabs (including non-YouTube tabs). Clicking an action that targets YouTube's active page state without tab awareness would fail unpredictably.

**Proposed Solution:** Add a tab-aware **"Add to queue"** button directly above **"Open on YouTube ↗"** in `DetailView.tsx` that sends `ADD_TO_YOUTUBE_QUEUE` directly to the active `youtube.com` tab's top-frame isolated content script (`{ frameId: 0 }`), which bridges to a lightweight MV3 `world: "MAIN"` content script that dispatches YouTube's native `addToPlaylistCommand` (`PLAYLIST_EDIT_LIST_TYPE_QUEUE`) on `<ytd-app>`.

--------------------------------------------------------------------------------

## Goals

* **G1 — Detail View Placement & Stable Layout:** Place an **"Add to queue"** button directly above **"Open on YouTube ↗"** in `src/sidepanel/DetailView.tsx`, preserving `useTabZoom` `rem` typography scaling, right-aligned layout at all zoom levels, and narrow (~360px) Side Panel readability.
* **G2 — Active `youtube.com` Tab Gating (Disable, Not Hide):** Enable the button only when the active tab in the Side Panel's current browser window is on `www.youtube.com` or `youtube.com`. On any other tab (including non-YouTube sites, `chrome://` pages, `music.youtube.com`, or `studio.youtube.com`), render the button disabled with tooltip `"Switch to a YouTube tab to add to queue"`.
* **G3 — Native Watch Queue Semantics (Empty vs. Existing Queue):** When YouTube's Watch Queue is empty, create a new queue starting with the viewed video as the first item (opening YouTube's miniplayer on browse pages or populating the Watch Queue panel on `/watch` pages). When a Watch Queue already exists, append the video to the end of the queue without clearing existing items.
* **G4 — Off-DOM & Page-Agnostic Reliability:** Work regardless of whether the video's card is still mounted in the DOM (after scrolling, on `/`, `/watch`, `/results`, `/@channel`, or `/feed/*`), and allow queuing YouTube Shorts summaries (`isShorts: true`) by `videoId` identically to standard videos. *(Note: when the active tab itself is on `/shorts/*`, YouTube's Shorts player has no miniplayer surface, so YouTube may accept the queue command without surfacing a miniplayer—verified during Milestone 3 live testing.)*
* **G5 — Clear Inline Feedback & Graceful Failure:** Show inline button states in the Side Panel (`"Add to queue"` → `"Adding…"` → `"Added ✓"` briefly, or a concise inline error message on failure) while letting YouTube's native miniplayer and in-page toast provide YouTube-side feedback.
* **G6 — Zero New Manifest Permissions & Chrome/Edge MV3 Parity:** Implement active-tab detection and MAIN-world command dispatch without adding `"tabs"` or `"scripting"` permissions to `wxt.config.ts`, building cleanly on both Chrome (`bun run build`) and Edge (`bun run build:edge`).

## Non-Goals

* **NG1 — No "Add to queue" in MasterList:** Only the Detail view (`DetailView.tsx`) gets the button; `MasterList.tsx` stays uncluttered.
* **NG2 — No Cross-Tab / Background-Tab Queueing:** The extension will not search for or activate a background YouTube tab when the user's current active tab is not on `youtube.com`.
* **NG3 — No Custom Extension Toast on YouTube:** YouTube's native miniplayer and native "Added to queue" toast provide in-page feedback; `src/content/toast.ts` is not invoked for Watch Queue actions.
* **NG4 — No Queue State Mirroring in `chrome.storage.session`:** The extension does not track or persist which videos are inside YouTube's Watch Queue, nor does it deduplicate against YouTube's internal queue state.
* **NG5 — No Clickable Thumbnails, Clickable Timestamps, or Copy Action:** Those remain out of scope per `docs/designs/side-panel-queue.md` NG5.
* **NG6 — No YouTube Music or YouTube Studio Support:** `music.youtube.com` and `studio.youtube.com` use different Polymer shells (`ytmusic-app`, `ytcp-app`) and are excluded.

## Open Questions

None — all product decisions were confirmed with the author:
1. Non-YouTube active tab behavior: **Disable with tooltip** (`"Switch to a YouTube tab to add to queue"`).
2. Shorts (`isShorts: true`): **Allow** adding by `videoId` (same as standard videos).
3. Feedback: **Inline Side Panel button state** (`"Adding…"` → `"Added ✓"` / inline error) + YouTube's native miniplayer/toast.

--------------------------------------------------------------------------------

## Critical User Journeys (CUJs)

### CUJ 1: Start a New YouTube Watch Queue from a Completed Summary

* **Given:** The user is on `https://www.youtube.com/` with no active YouTube Watch Queue, has the Side Panel open on a completed summary's Detail view (even if they scrolled past the card), and clicks **"Add to queue"** above **"Open on YouTube ↗"**.
* **When:** The Side Panel dispatches `ADD_TO_YOUTUBE_QUEUE` to the active YouTube tab.
* **Then:**
  * The button briefly displays `"Adding…"` (disabled with `aria-busy="true"` while in flight).
  * YouTube's `<ytd-app>` executes `addToPlaylistCommand` with `onCreateListCommand`, creating a new Watch Queue with this video as the first item and opening YouTube's miniplayer.
  * The button transitions to `"Added ✓"` for 2 seconds, then returns to `"Add to queue"`.

### CUJ 2: Append a Second Video (or Short) to an Existing Watch Queue from Another YouTube Page

* **Given:** YouTube's Watch Queue already contains Video A (or the user is on a `/watch` page), and the user opens the Detail view for Video B (standard video or Short) in the Side Panel.
* **When:** The user clicks **"Add to queue"**.
* **Then:**
  * Video B is appended to the existing Watch Queue without clearing Video A, and YouTube displays its native queue confirmation / updates the miniplayer queue count.
  * The Side Panel button transitions `"Adding…"` → `"Added ✓"` → `"Add to queue"`.

### CUJ 3: Active Tab Is Not on YouTube

* **Given:** The user has the Side Panel open on a Detail view and switches to a non-YouTube tab (e.g., `https://github.com`, `chrome://extensions`, or `https://studio.youtube.com`), or navigates the active tab away from `youtube.com`.
* **When:** `chrome.tabs.onActivated` or `chrome.tabs.onUpdated` (`status === "loading" | "complete"` or `url` change) fires for the Side Panel's window.
* **Then:**
  * The **"Add to queue"** button immediately becomes disabled with tooltip `"Switch to a YouTube tab to add to queue"`.
  * Switching back to a `www.youtube.com` tab immediately re-enables the button without reopening the Side Panel.

### CUJ 4: Graceful Error Recovery (Orphaned Content Script or Unupgraded Page)

* **Given:** The active tab is on `www.youtube.com`, but the tab was opened before an extension reload (content script missing), is mid-reload, or `<ytd-app>` has not yet been upgraded by Polymer.
* **When:** The user clicks **"Add to queue"**.
* **Then:**
  * The request fails fast (immediately on missing receiver or unupgraded `<ytd-app>`, or within a 3-second bridge timeout) and never falsely reports `"Added ✓"`.
  * The button returns to a clickable `"Add to queue"` state and displays a concise inline error message (`role="alert"`, e.g., `"YouTube tab isn't ready — reload it and try again."` or `"YouTube page is not ready. Try again."`) directly under the action row.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### System Architecture & Data Flow

```text
+------------------------------------------+
| Side Panel (Extension Page)              |
| src/sidepanel/DetailView.tsx             |
| src/sidepanel/useActiveYouTubeTab.ts     |
| - Tracks active tab in current window    |
| - Enables button iff www.youtube.com     |
| - chrome.tabs.sendMessage(tabId,         |
|     { type: "ADD_TO_YOUTUBE_QUEUE",      |
|       videoId }, { frameId: 0 })         |
+--------------------+---------------------+
                     | chrome.tabs.sendMessage
                     v
+------------------------------------------+
| YouTube Tab — Isolated World             |
| entrypoints/youtube.content.ts           |
| src/content/youtube-queue-client.ts      |
| - Validates via isValidYouTubeVideoId()  |
| - Generates crypto.randomUUID() reqId    |
| - Dispatches CustomEvent to MAIN world   |
| - Awaits matching response (3s timeout)  |
+--------------------+---------------------+
                     | window.dispatchEvent (CustomEvent)
                     v
+------------------------------------------+
| YouTube Tab — MAIN World (zero chrome.*) |
| entrypoints/youtube-queue-bridge.content |
| src/content/youtube-queue-bridge.ts      |
| - Finds upgraded <ytd-app>               |
| - Builds addToPlaylistCommand            |
|   (PLAYLIST_EDIT_LIST_TYPE_QUEUE +       |
|    onCreateListCommand)                  |
| - Calls app.resolveCommand(...)          |
|   (or app.fire / yt-action if absent)    |
| - Dispatches response CustomEvent        |
+------------------------------------------+
```

Note that `entrypoints/background.ts` and `chrome.storage.session` are **not** in the call path. This preserves single-writer queue ownership, avoids waking an idle MV3 service worker, and ensures Watch Queue clicks never contend with `writeChain` or an active offscreen analysis job.

### 1. Shared URL & Video ID Helpers (`src/shared/youtube-url.ts`)

Add two pure helpers to `src/shared/youtube-url.ts` (zero `chrome.*` dependencies so they are safe to import from Side Panel, isolated content scripts, and the MAIN-world bridge):

```ts
const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidYouTubeVideoId(videoId: string): boolean {
  return typeof videoId === "string" && YOUTUBE_VIDEO_ID_PATTERN.test(videoId);
}

export function isYouTubeWatchQueueTabUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return url.hostname === "www.youtube.com" || url.hostname === "youtube.com";
  } catch {
    return false;
  }
}
```

`isYouTubeWatchQueueTabUrl` explicitly excludes `music.youtube.com`, `studio.youtube.com`, `m.youtube.com`, `chrome://`, and non-YouTube URLs.

### 2. Active-Tab YouTube Detection (`src/sidepanel/useActiveYouTubeTab.ts`)

* **Zero new manifest permissions:** `wxt.config.ts` already declares `host_permissions: ["*://*.youtube.com/*"]`. In Chrome and Edge MV3, `chrome.tabs.query({ active: true, currentWindow: true })`, `chrome.tabs.onActivated`, and `chrome.tabs.onUpdated` work without the `"tabs"` permission, and `tab.url` is populated exclusively for tabs matching `host_permissions` (`*://*.youtube.com/*`) and omitted (`undefined`) for all other origins.
* **Single window-scoped `syncActiveTab()` helper with race protection:**
  * Track `disposed = false`, `syncSeq = 0`, `currentWindowId: number | null = null`, and `currentActiveTabId: number | null = null`.
  * `syncActiveTab()` increments `const seq = ++syncSeq` and calls `chrome.tabs?.query?.({ active: true, currentWindow: true })`. When it resolves, if `disposed || seq !== syncSeq`, discard the stale result. Otherwise extract `tab = tabs?.[0]`, record `currentWindowId = tab?.windowId ?? currentWindowId`, `currentActiveTabId = typeof tab?.id === "number" ? tab.id : null`, and update React state `{ tabId: currentActiveTabId, isYouTubeTab: isYouTubeWatchQueueTabUrl(tab?.url) }`.
  * Because `query({ active: true, currentWindow: true })` is always scoped to the Side Panel's own window, there is no multi-window leak even if another window fires `onActivated` before initial mount resolves.
  * **Listeners (defensively optional-chained like `src/sidepanel/useTabZoom.ts` so partial mocks in existing tests never throw):**
    * `chrome.tabs?.onActivated?.addListener((activeInfo) => ...)`: if `currentWindowId !== null && activeInfo.windowId !== currentWindowId`, return; otherwise call `void syncActiveTab()`.
    * `chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => ...)`: if `currentActiveTabId === null || tabId !== currentActiveTabId`, return; whenever `changeInfo.url !== undefined || changeInfo.status === "loading" || changeInfo.status === "complete"`, update `isYouTubeTab = isYouTubeWatchQueueTabUrl(changeInfo.url ?? tab?.url)`.
      * Reacting to `changeInfo.status === "loading"` is critical without `"tabs"` permission: when navigating away from `youtube.com` to a non-YouTube origin, `changeInfo.url` and `tab.url` become `undefined` on `"loading"`, immediately disabling the button instead of waiting for `"complete"`. On YouTube-to-YouTube navigations, `tab.url` remains populated during `"loading"`, so the button stays enabled without flicker.
  * Clean up both listeners and set `disposed = true` on unmount.

### 3. MAIN-World YouTube Watch Queue Dispatch (`src/content/youtube-queue-bridge.ts`)

* **Strict MAIN-World Import Boundary:** `entrypoints/youtube-queue-bridge.content.ts` and `src/content/youtube-queue-bridge.ts` execute in YouTube's page MAIN world and **must never** import `chrome.*` APIs or extension-only modules (they may import only pure helpers such as `isValidYouTubeVideoId` from `src/shared/youtube-url.ts`).
* **Entrypoint (`entrypoints/youtube-queue-bridge.content.ts`):**
  ```ts
  import { registerYouTubeQueueBridge } from "../src/content/youtube-queue-bridge";

  export default defineContentScript({
    matches: ["*://*.youtube.com/*"],
    world: "MAIN",
    runAt: "document_idle",
    main() {
      registerYouTubeQueueBridge();
    },
  });
  ```
  WXT compiles `world: "MAIN"` into a standard MV3 `content_scripts` manifest entry with `"world": "MAIN"` (supported in Chrome 111+ and Edge 111+, requiring zero additional permissions).
* **Command Payload (`buildAddToQueueCommand(videoId)`):**
  ```ts
  export function buildAddToQueueCommand(videoId: string) {
    return {
      signalServiceEndpoint: {
        signal: "CLIENT_SIGNAL",
        actions: [
          {
            addToPlaylistCommand: {
              openMiniplayer: true,
              openListPanel: true,
              videoId,
              listType: "PLAYLIST_EDIT_LIST_TYPE_QUEUE",
              onCreateListCommand: {
                commandMetadata: {
                  webCommandMetadata: {
                    sendPost: true,
                    apiUrl: "/youtubei/v1/playlist/create",
                  },
                },
                createPlaylistServiceEndpoint: {
                  videoIds: [videoId],
                  params: "CAQ%3D",
                },
              },
              videoIds: [videoId],
              videoCommand: {
                commandMetadata: {
                  webCommandMetadata: {
                    url: `/watch?v=${videoId}`,
                    webPageType: "WEB_PAGE_TYPE_WATCH",
                    rootVe: 3832,
                  },
                },
                watchEndpoint: {
                  videoId,
                },
              },
            },
          },
        ],
      },
    };
  }
  ```
* **Empty Queue vs. Existing Queue Behavior:**
  * YouTube's Polymer command router handles both states natively via this single command structure:
    * **Queue empty:** `addToPlaylistCommand` invokes `onCreateListCommand` (`/youtubei/v1/playlist/create` with `params: "CAQ%3D"` and `videoIds: [videoId]`), initializes a new session Watch Queue with `videoId` as item #1, and opens the miniplayer (`openMiniplayer: true`) on non-`/watch` pages (or populates the queue panel on `/watch`).
    * **Queue already active:** `addToPlaylistCommand` appends `videoId` to the existing Watch Queue without overwriting existing items and triggers YouTube's native "Added to queue" toast.
  * **Shorts (`isShorts: true`):** YouTube's Watch Queue accepts Shorts video IDs via the same `addToPlaylistCommand` payload and plays them in the miniplayer/watch queue.
* **Three-Tier `<ytd-app>` Dispatch Strategy (`dispatchAddToQueueOnYtdApp(videoId, doc)` → `Promise<AddToYouTubeQueueResponse>`):**
  1. Validate `isValidYouTubeVideoId(videoId)`. If invalid, return `{ ok: false, error: "Invalid YouTube video ID." }`.
  2. Locate `const app = doc.querySelector("ytd-app") as YtdAppElement | null`. If `null`, return `{ ok: false, error: "YouTube page is not ready. Try again." }`.
  3. **Tier 1 (Preferred — fail-fast if present):** If `typeof app.resolveCommand === "function"`, invoke `const res = app.resolveCommand(command)` inside `try/catch`. If `res` is a thenable (`res && typeof (res as PromiseLike<unknown>).then === "function"`), `await res`. If Tier 1 throws or rejects, **fail fast** (do not double-dispatch via Tier 2) and return `{ ok: false, error: "YouTube rejected the queue command." }`.
  4. **Tier 2 (Polymer `fire` fallback — only if `resolveCommand` is absent):** Else if `typeof app.fire === "function"`, invoke `app.fire("yt-action", { actionName: "yt-service-request", args: [app, command], optionalAction: false, returnValue: [] })` inside `try/catch` (returning `{ ok: false, error: "YouTube rejected the queue command." }` on throw).
  5. **Tier 3 (Upgraded-element `CustomEvent` fallback — only if both `resolveCommand` and `fire` are absent):** Verify `<ytd-app>` is actually upgraded by Polymer (`Boolean(customElements?.get?.("ytd-app")) || app.constructor !== HTMLElement`). If **not** upgraded, return `{ ok: false, error: "YouTube page is not ready. Try again." }` (prevents silent no-op false positives on server-rendered `<ytd-app>` before hydration). If upgraded, dispatch `new CustomEvent("yt-action", { bubbles: true, composed: true, detail: { actionName: "yt-service-request", args: [app, command], optionalAction: false, returnValue: [] } })` on `app`.
* **Listener Lifecycle & Dropdown-Close Bridge:** `registerYouTubeQueueBridge(targetWindow = window, doc = document): () => void` attaches both the `YOUTUBE_QUEUE_REQUEST_EVENT` listener on `targetWindow` and a `CLOSE_YOUTUBE_DROPDOWN_EVENT` (`"yt-ai:close-youtube-dropdown"`) listener on `doc` (which closes YouTube's Polymer `tp-yt-iron-dropdown` in MAIN world for `src/content/menu-injector.ts`), returning a cleanup function that removes both listeners (ensuring zero listener leaks across unit tests).

### 4. Isolated ↔ MAIN World Bridge Protocol (`src/content/youtube-queue-client.ts`)

* **Event names:**
  * Request: `"yt-ai:add-to-youtube-queue:request"`
  * Response: `"yt-ai:add-to-youtube-queue:response"`
* **Request correlation, validation & timeout:**
  * `requestAddToYouTubeQueue(videoId: string, timeoutMs = 3000, targetWindow: Window = window): Promise<AddToYouTubeQueueResponse>` (the optional `targetWindow` exists for testability) validates `isValidYouTubeVideoId(videoId)`, generates `requestId = crypto.randomUUID()`, registers a listener on `window` for the response event, dispatches the request `CustomEvent` with `{ requestId, videoId }`, and cleans up both listener and timeout timer on resolution or timeout.
  * **Strict response normalization:** Only accept `event instanceof CustomEvent` where `detail` is a non-null object with `detail.requestId === requestId`. If `detail.ok === true`, resolve `{ ok: true }`. Otherwise, resolve `{ ok: false, error }` where `error` is `typeof detail.error === "string" && detail.error.trim().length > 0 ? detail.error.trim().slice(0, 200) : "Could not add video to YouTube queue."`.
  * On timeout, resolve `{ ok: false, error: "YouTube queue bridge timed out. Reload the tab and try again." }`.
* **Security boundary:** The MAIN-world bridge has zero `chrome.*` access; the isolated content script only trusts responses matching its in-flight `requestId` and returns normalized `{ ok, error }` payloads.

### 5. Extension Message Contract (`src/shared/types.ts` & `entrypoints/youtube.content.ts`)

Add to `src/shared/types.ts`:

```ts
export interface AddToYouTubeQueueResponse {
  ok: boolean;
  error?: string;
}
```

Extend `ExtensionMessage`:

```ts
| { type: "ADD_TO_YOUTUBE_QUEUE"; videoId: string }
```

In `entrypoints/youtube.content.ts`, inside `chrome.runtime.onMessage.addListener`:
* Handle `message.type === "ADD_TO_YOUTUBE_QUEUE"` by calling:
  ```ts
  requestAddToYouTubeQueue(message.videoId).then(sendResponse, () =>
    sendResponse({
      ok: false,
      error: "Could not add video to YouTube queue.",
    } satisfies AddToYouTubeQueueResponse),
  );
  return true;
  ```
  The explicit rejection handler guarantees the MV3 message channel never dangles on unexpected errors.

### 6. Side Panel Detail View UI (`src/sidepanel/DetailView.tsx` & `src/sidepanel/SidePanelApp.tsx`)

* **Props added to `DetailViewProps`:**
  ```ts
  canAddToYouTubeQueue: boolean;
  onAddToYouTubeQueue: (videoId: string) => Promise<AddToYouTubeQueueResponse>;
  ```
* **Layout directly above `"Open on YouTube ↗"`:**
  * In the metadata/actions row below the video title (`DetailView.tsx`, the row containing `<VerdictBadge />` and the action links), keep `<VerdictBadge />` on the left (`alignItems: "flex-start"`) and group the right-side actions in a vertical flex column (`display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, marginLeft: "auto"`):
    1. **`"Add to queue"` button** (`data-testid="add-to-youtube-queue-button"`):
       * **Disabled when `!canAddToYouTubeQueue || queueActionState === "adding"`**.
       * `aria-busy={queueActionState === "adding"}`.
       * Tooltip (`title`): `"Switch to a YouTube tab to add to queue"` when `!canAddToYouTubeQueue`; `"Add to YouTube watch queue"` when enabled.
       * Label by state:
         * `"idle"` / `"error"`: `"Add to queue"`
         * `"adding"`: `"Adding…"`
         * `"added"`: `"Added ✓"` (auto-resets to `"idle"` after `2000ms`).
       * Styling: matches Detail view's dark theme (`#282A2E` background, `1px solid #444746`, `borderRadius: 8`, `fontSize: "0.75rem"`, `fontWeight: 600`; disabled state uses `opacity: 0.5`, `cursor: "not-allowed"`; `"added"` state uses `#1B3B2B` / `#6DD58C` accent).
    2. **`"Open on YouTube ↗"` link** directly below it (unchanged `href`, `target="_blank"`, `rel="noopener noreferrer"`).
  * **Inline error feedback:** When `queueActionState === "error"` and `queueActionError` is set, render a compact inline error line (`role="alert"`, `data-testid="add-to-queue-error"`, `#F28B82`, `0.75rem`) directly beneath the action row.
* **In-flight race & timer safety in `DetailView.tsx`:**
  * Maintain `mountedRef` (setting `mountedRef.current = true` inside the mount `useEffect` before returning cleanup `() => { mountedRef.current = false }` so React 19 StrictMode double-effects never leave it `false`), `actionSeqRef`, and `resetTimerRef`.
  * On unmount or `job.jobId` change: increment `actionSeqRef.current`, clear `resetTimerRef.current`, and reset `queueActionState` to `"idle"` and `queueActionError` to `null`.
  * On click: clear `resetTimerRef.current` immediately (prevents a prior `"Added ✓"` 2s timer from clobbering a new `"adding"` request), capture `const seq = ++actionSeqRef.current`, set `"adding"`, await `onAddToYouTubeQueue(job.video.videoId)`. After awaiting, if `!mountedRef.current || seq !== actionSeqRef.current`, ignore the stale result.
* **Side Panel sender helper (`SidePanelApp.tsx`):**
  * `useActiveYouTubeTab()` provides `{ tabId, isYouTubeTab }`.
  * `handleAddToYouTubeQueue(videoId)`:
    * If `!isYouTubeTab || tabId === null`, returns `{ ok: false, error: "Switch to a YouTube tab to add to queue." }`.
    * If `typeof chrome === "undefined" || !chrome.tabs?.sendMessage`, returns `{ ok: false, error: "YouTube tab isn't ready — reload it and try again." }`.
    * Calls `chrome.tabs.sendMessage(tabId, { type: "ADD_TO_YOUTUBE_QUEUE", videoId } satisfies ExtensionMessage, { frameId: 0 })`.
    * Catches missing-receiver errors (`Receiving end does not exist` / rejected promise) and returns `{ ok: false, error: "YouTube tab isn't ready — reload it and try again." }`.
    * If response is undefined/malformed, returns `{ ok: false, error: "Could not add video to YouTube queue." }`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: DOM Card-Click Automation (`triggerAddToQueueOnCard`)

* **Pros:** Does not require a MAIN-world content script or internal YouTube command schemas.
* **Cons:** Fails whenever the video card is not currently mounted in the DOM (scrolled off-screen, navigated to another YouTube page, or viewing a `/watch` page). Also breaks on YouTube UI/localization changes to the 3-dot menu and hover overlay.
* **Reason for Rejection:** Cannot satisfy G4 (off-DOM reliability).

### Alternative B: `chrome.scripting.executeScript({ world: "MAIN" })` from Background

* **Pros:** Runs on-demand only when the user clicks "Add to queue" instead of registering a static MAIN-world content script.
* **Cons:** Requires re-adding the `"scripting"` permission to `wxt.config.ts` (which was intentionally removed in `side-panel-queue.md`), forces a round-trip through `entrypoints/background.ts` (waking the MV3 service worker), and increases permission review surface in Chrome/Edge Web Stores.
* **Reason for Rejection:** A declarative MV3 `world: "MAIN"` content script requires zero new permissions, has negligible idle footprint (one event listener), and keeps `wxt.config.ts` permissions minimal.

### Alternative C: Direct Innertube `fetch("/youtubei/v1/playlist/create")` from Offscreen/Content Script

* **Pros:** Does not touch `<ytd-app>` Polymer internals.
* **Cons:** Creating a playlist via raw HTTP does **not** update YouTube's live in-memory Polymer Watch Queue state or open the miniplayer UI in the active tab; the user would see nothing happen in the browser.
* **Reason for Rejection:** Emulating native "Add to queue" requires driving `<ytd-app>`'s client-side Watch Queue state and miniplayer.

### Alternative D: Routing `ADD_TO_YOUTUBE_QUEUE` Through `entrypoints/background.ts`

* **Pros:** Centralizes all extension message routing in the service worker.
* **Cons:** Adds an extra IPC hop and wakes the MV3 service worker even though `SidePanelApp` already queries `chrome.tabs` for `useActiveYouTubeTab` and `useTabZoom` and this action never writes to `chrome.storage.session`.
* **Reason for Rejection:** Direct `chrome.tabs.sendMessage` from the Side Panel to the active YouTube tab is simpler, lower-latency, and keeps `entrypoints/background.ts` focused on single-writer session queue management.

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Privacy & On-Device Boundary:** Zero external AI APIs or third-party servers. Only YouTube's own client-side command router on the user's active `youtube.com` tab is invoked.
* **Permissions Minimalism:** Zero new manifest permissions added to `wxt.config.ts`. Reuses existing `host_permissions: ["*://*.youtube.com/*"]`.
* **Cross-Browser Compatibility:** Must build cleanly with zero TypeScript or bundle errors on both Chrome (`bun run build`) and Edge (`bun run build:edge`) using standard MV3 `world: "MAIN"` content scripts and `chrome.tabs` APIs.
* **Resilience & Non-Blocking UX:** A 3-second bridge timeout guarantees the button never gets stuck in `"Adding…"`. Failures never affect `chrome.storage.session` or ongoing background AI analyses.

--------------------------------------------------------------------------------

## Additional Resources

* [Side Panel Queue Design](./side-panel-queue.md) — Parent Side Panel architecture (NG5 and Alternative C explicitly superseded above for Detail view Watch Queue integration).
* [Chrome MV3 Content Scripts `world: "MAIN"`](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts#isolated_world) — Standard MV3 MAIN-world content script declaration.

## Future Improvements

* **Live YouTube Queue Detection / Undo:** If YouTube exposes a stable read-only signal for current miniplayer queue contents, indicate whether a video is already in the active Watch Queue.
* **Fallback tier telemetry:** Add an optional debug log when falling back from `app.resolveCommand` to `app.fire` / `CustomEvent` so YouTube frontend changes are spotted quickly during manual testing.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All changes follow strict TDD (write failing unit/component tests before each behavior change) and respect `AGENTS.md`'s maximum of 2 parallel workers with non-overlapping file ownership.

### Target Files to Create and Modify

#### Milestone 1 — Shared Contracts & URL Helpers (Sequential — Coordinator / 1 Owner)

1. **`src/shared/types.ts`** (Modify)
   * Add `AddToYouTubeQueueResponse` (`{ ok: boolean; error?: string }`) and extend `ExtensionMessage` with `{ type: "ADD_TO_YOUTUBE_QUEUE"; videoId: string }`.
2. **`src/shared/youtube-url.ts`** (Modify)
   * Add `isValidYouTubeVideoId(videoId: string): boolean` and `isYouTubeWatchQueueTabUrl(rawUrl: string | undefined): boolean` accepting `http(s)://www.youtube.com/*` and `http(s)://youtube.com/*` while rejecting `music.youtube.com`, `studio.youtube.com`, `m.youtube.com`, `chrome://`, and non-YouTube URLs.
3. **`src/shared/__tests__/youtube-url.test.ts`** (Modify)
   * Add unit tests covering `isValidYouTubeVideoId` and `isYouTubeWatchQueueTabUrl` across valid YouTube pages (`/`, `/watch`, `/shorts`, `/results`), excluded YouTube subdomains (`music.`, `studio.`, `m.`), non-YouTube URLs, and `undefined`/malformed inputs.

#### Milestone 2A — Content Script & MAIN-World Queue Bridge (Parallel Worker A)

4. **`src/content/youtube-queue-bridge.ts`** (Create)
   * Pure `buildAddToQueueCommand(videoId)` and `dispatchAddToQueueOnYtdApp(videoId, doc)` implementing the 3-tier dispatch (`app.resolveCommand` with thenable awaiting & fail-fast → `app.fire` → upgraded-element `CustomEvent("yt-action")`) plus `registerYouTubeQueueBridge(): () => void` returning an unsubscribe cleanup function. Zero `chrome.*` imports.
5. **`entrypoints/youtube-queue-bridge.content.ts`** (Create)
   * Thin WXT `defineContentScript({ matches: ["*://www.youtube.com/*", "*://youtube.com/*"], world: "MAIN", runAt: "document_idle", main })` calling `registerYouTubeQueueBridge()`.
6. **`src/content/youtube-queue-client.ts`** (Create)
   * Isolated-world `requestAddToYouTubeQueue(videoId, timeoutMs = 3000)` using `isValidYouTubeVideoId`, `crypto.randomUUID()` correlation, strict response normalization (bounded 200-char error), and 3-second timeout.
7. **`entrypoints/youtube.content.ts`** (Modify)
   * Handle `ADD_TO_YOUTUBE_QUEUE` in `chrome.runtime.onMessage` with `.then(sendResponse, fallbackError)` and `return true`.
8. **`src/content/__tests__/youtube-queue-bridge.test.ts`** (Create)
   * Unit tests for `buildAddToQueueCommand`, all 3 dispatch tiers (`resolveCommand` sync + async reject, `fire`, upgraded vs. unupgraded `CustomEvent`), missing `<ytd-app>`, invalid `videoId`, fail-fast on throwing `resolveCommand`, listener cleanup, and isolated-to-MAIN round-trip + malformed response + timeout handling.

#### Milestone 2B — Side Panel Active-Tab Hook & DetailView Action (Parallel Worker B)

9. **`src/sidepanel/useActiveYouTubeTab.ts`** (Create)
   * Window-scoped React hook with single `syncActiveTab()` (`chrome.tabs?.query?.({ active: true, currentWindow: true })`), monotonic `syncSeq` + `disposed` guards, and defensively optional-chained `onActivated` + `onUpdated` (`url` / `"loading"` / `"complete"`) listeners returning `{ tabId: number | null; isYouTubeTab: boolean }`.
10. **`src/sidepanel/DetailView.tsx`** (Modify)
    * Add `canAddToYouTubeQueue` and `onAddToYouTubeQueue` props. Render the **"Add to queue"** button (`aria-busy`, right-aligned via `marginLeft: "auto"`) directly above **"Open on YouTube ↗"** with disabled tooltip, `"Adding…"` → `"Added ✓"` (2s reset) transitions, `mountedRef`/`actionSeqRef`/`resetTimerRef` race guards, `job.jobId` state reset, and `role="alert"` inline error display.
11. **`src/sidepanel/SidePanelApp.tsx`** (Modify)
    * Wire `useActiveYouTubeTab()` and `handleAddToYouTubeQueue` (`chrome.tabs?.sendMessage(tabId, ..., { frameId: 0 })` with orphaned-script error handling) into `DetailView`.
12. **`src/sidepanel/__tests__/SidePanelApp.test.tsx`** (Modify)
    * Extend `TabsMockOptions` backward-compatibly with optional `urlByTab`, `windowId`, `onUpdated`, and `sendMessage` (preserving all existing zoom/panel tests). Add component tests verifying: button placement above `"Open on YouTube ↗"`, enabled on `www.youtube.com` and disabled with tooltip on non-YouTube / `studio.youtube.com` tabs, immediate disable on `onUpdated` (`status: "loading"` with `url: undefined`) and `onActivated`, `"Adding…"` → `"Added ✓"` → `"Add to queue"` flow, re-click during `"Added ✓"` timer cancellation, Shorts support, inline error on failed/orphaned tab, and state/in-flight reset when switching summaries.

#### Milestone 3 — Verification & Docs Sync (Sequential — Coordinator)

13. Run `bun test`, `bun run build` (Chrome), and `bun run build:edge` (Edge), verify `manifest.json` outputs include the MAIN-world content script with zero new permissions, and manually verify on live `youtube.com` (empty queue, existing queue, scrolled/off-DOM card, `/watch` page, Shorts summary from browse/`/watch` tab, clicking while active tab is on `/shorts/*`, signed-in vs. signed-out session, and non-YouTube tab).
14. Update `docs/designs/side-panel-queue.md` (cross-reference note on NG5 / Alternative C) and affected directory `README.md` files if needed.
