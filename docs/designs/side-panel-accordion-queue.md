# Side Panel Accordion Queue (V1.1.0)

* **Author:** Sung
* **Status:** Proposed
* **Date:** 2026-12-02

--------------------------------------------------------------------------------

## Overview

For V1.1.0, this design replaces the Chrome/Edge Side Panel's two-screen Master/Detail navigation (`SidePanelApp.tsx`, `MasterList.tsx`, `DetailView.tsx`) with a single-view **accordion queue list**.

Collapsed cards remain compact (96×54 thumbnail, 2-line title, verdict/fallback or `Failed` pill, top-right monochrome SVG trashcan delete button, and a bottom-right monochrome SVG chevron `⌄` indicating the expand action). Clicking a `ready` or `failed` card expands it inline (~180ms transition, respecting `prefers-reduced-motion`) to reveal:

* A slim top bar above the thumbnail with the status pill on the left and a bordered monochrome `⌃` collapse button on the right (no delete button near collapse).
* A full-width 16:9 thumbnail with no overlaid buttons.
* The full video title, **"Add to queue"** button, and **"Open on YouTube ↗"** link below the thumbnail.
* For `ready` cards: optional fallback banner, **Summary**, and **Timeline**. For `failed` cards: the failure reason (`job.error`).
* A 2-column footer at the bottom of the expanded card: **`⌃ Collapse`** on the left and a red-tinted **`[trash SVG] Remove`** button on the right.

Pending cards (`queued`, `fetching`, `analyzing`) remain non-clickable and non-expandable, but gain the top-right monochrome SVG trashcan button so queued or in-progress jobs can be deleted. The sticky blue pending-status strip moves into this single view inside the shared sticky header wrapper and smooth-scrolls to the active pending card when clicked. Expansion defaults to single-open, with a checkbox in the Options/Settings page (`allowMultiExpand`, persisted in `chrome.storage.sync`) to allow expanding multiple cards at once.

### Explicit Override of Prior Designs

This design supersedes the following decisions in prior design docs:

* **Supersedes [side-panel-queue.md](./side-panel-queue.md) Master/Detail navigation:** Replaces the separate Detail screen, header/floating `← Back` buttons, and `Alt+ArrowLeft` back shortcut with inline accordion expansion. Also relaxes `deleteTerminalJob` so pending (`queued`, `fetching`, `analyzing`) jobs can be deleted from the queue.
* **Extends [add-to-youtube-queue.md](./add-to-youtube-queue.md) NG1:** Places **"Add to queue"** inside expanded accordion cards (both `ready` and `failed` cards) instead of a separate Detail screen; collapsed cards remain uncluttered without **"Add to queue"**.

All other project invariants remain unchanged: Chrome + Edge MV3 parity, single-writer `chrome.storage.session` ownership in `entrypoints/background.ts`, on-device-only inference (no external AI APIs), `rem`-only inline typography for `useTabZoom`, and strict TDD. Implementation must happen on a dedicated git feature branch (never directly on `main`), with one Conventional Commit per goal (G1–G7) after verifying all relevant tests pass.

--------------------------------------------------------------------------------

## The Problem

Today, reading summaries in the Side Panel requires switching back and forth between two full-screen views (`MasterList` and `DetailView`):

1. **Navigation friction:** Checking 4–5 queued summaries takes 2× as many clicks (click card → read → click `← Back` or press `Alt+ArrowLeft` → locate the next card → repeat), and losing sight of the queue list while reading breaks spatial orientation.
2. **No removal from Detail view:** After deciding a video is clickbait or already answered in `DetailView`, the user cannot remove it directly—they must navigate back to `MasterList`, re-locate the card, and click `×`.
3. **Opaque or noisy failed cards:** Failed cards print raw error text inline in the collapsed list, stretching card heights inconsistently, and offer no **"Add to queue"** or **"Open on YouTube ↗"** actions even though the YouTube video itself still exists.
4. **Ambiguous `×` icon & undeletable pending items:** Using `×` for permanent removal can be misread as "close/collapse" once cards expand, and users cannot remove an accidentally queued or slow-running pending job without clicking **Clear** (which wipes the entire queue).

**Proposed Solution:** Unify `MasterList` and `DetailView` into a single-view accordion queue with inline expansion, clear separation between collapse (`⌃` / `⌃ Collapse` / `Escape`) and deletion (monochrome trashcan SVG / red-tinted `Remove`), expandable failed cards with YouTube actions, deletable pending cards, a sticky click-to-scroll pending strip, and an Options toggle for multi-open mode.

--------------------------------------------------------------------------------

## Goals

* **G1 — Single-View Accordion Queue:** Eliminate the separate `DetailView` screen, header/floating `← Back` buttons, and `Alt+ArrowLeft` shortcut; expand `ready` and `failed` cards inline in place.
* **G2 — Clear Collapse vs. Remove Affordances:** Use a monochrome inline SVG chevron showing the *action* (`⌄` to expand when collapsed, `⌃` to collapse when expanded), a 2-column expanded footer (`⌃ Collapse` | red-tinted `[trash SVG] Remove`), `Escape` key collapse, and a monochrome SVG trashcan icon replacing `×` on all collapsed and pending cards—with no delete control adjacent to the top collapse button.
* **G3 — Smooth, Stable Transitions:** Animate accordion disclosure (~180ms, disabled under `prefers-reduced-motion: reduce`) and compensate scroll position in single-open mode so collapsing a tall card above the clicked item never jumps the clicked card away from the pointer.
* **G4 — Expandable Failed Cards with YouTube Actions:** Render collapsed failed cards with a compact `Failed` pill (hover tooltip showing `job.error`), and expand them to show the full error reason plus **"Add to queue"** and **"Open on YouTube ↗"**.
* **G5 — Deletable Non-Expandable Pending Cards & Sticky Strip:** Keep pending cards (`queued`, `fetching`, `analyzing`) non-clickable/non-expandable while allowing individual deletion via the top-right trashcan SVG (dropping stale offscreen results safely). Show the sticky blue pending-status strip in the single view and smooth-scroll to the active pending card when clicked.
* **G6 — Configurable Expansion Mode with Live Sync:** Default to single-open mode and add an `"Allow expanding multiple summaries at once"` checkbox (`allowMultiExpand`, default `false`) in `SettingsPanel.tsx` (`chrome.storage.sync`), propagating live changes to open Side Panels via `chrome.storage.sync.onChanged`.
* **G7 — Accessibility & Zoom Parity:** Implement WAI-ARIA accordion semantics (`aria-expanded`, `aria-controls`, `role="region"`, `inert` collapsed bodies, focus restoration on collapse/delete) and preserve `rem`-only inline font sizes for `useTabZoom`.

## Non-Goals

* **NG1 — No Undo Toast for Deletion:** Removal remains immediate; visual separation (trashcan icon + red-tinted `Remove` button) prevents accidental deletion.
* **NG2 — No Drag-to-Reorder:** Queue ordering remains strict FIFO (`enqueuedAt` ascending).
* **NG3 — No "Retry Analysis" Button on Failed Cards:** Failed cards expose **"Add to queue"** and **"Open on YouTube ↗"** only; retrying analysis would require new background/offscreen retry flows.
* **NG4 — No Persistent Expanded State:** `expandedJobIds` stays in-memory React state and resets when the Side Panel closes and reopens.
* **NG5 — No Mid-Flight Inference Abort:** Deleting an active `fetching`/`analyzing` job immediately removes it from the queue and clears `activeJobId` so its eventual offscreen response is discarded, without terminating the offscreen document mid-inference.
* **NG6 — No Clickable Thumbnails, Clickable Timestamps, or Copy Action:** Remains out of scope per [side-panel-queue.md](./side-panel-queue.md) NG5.

## Open Questions

None — all product and UX decisions were resolved during `/egm-brainstorm` and confirmed against the reference mockup.

--------------------------------------------------------------------------------

## Critical User Journeys (CUJs)

### CUJ 1: Expand, Read, and Collapse a Ready Summary (Single-Open Default)

* **Given:** The Side Panel shows 3 `ready` summaries in the queue, `allowMultiExpand` is `false` (default), and all cards are collapsed.
* **When:** The user clicks Card 1 to expand it, reads the full-width 16:9 thumbnail, Summary, and Timeline, and then either clicks the top-right bordered `⌃` button, clicks the bottom-left `⌃ Collapse` button, presses `Escape`, or clicks Card 2.
* **Then:**
  * Card 1 expands smoothly (~180ms) with its status badge on the top-left, bordered `⌃` on the top-right, full-width 16:9 thumbnail below, title + `Add to queue` + `Open on YouTube ↗`, body sections, and 2-column `[⌃ Collapse] | [🗑 Remove]` footer.
  * Collapsing via `⌃`, `⌃ Collapse`, or `Escape` collapses Card 1 and returns keyboard focus to Card 1's trigger.
  * Clicking Card 2 while Card 1 is open collapses Card 1 and expands Card 2 without jumping Card 2 away from the user's cursor.

### CUJ 2: Remove a Summary Quickly from Expanded or Collapsed State

* **Given:** The user has a `ready` card expanded (or collapsed) in the Side Panel.
* **When:** The user clicks the red-tinted `[trash SVG] Remove` button in the expanded card's bottom footer (or the top-right monochrome trashcan SVG on a collapsed card).
* **Then:**
  * The job is immediately removed from the queue via `DELETE_JOB`.
  * If focus was inside the deleted card, focus moves to the next card's trigger (or the previous card if it was last, or the header area if the queue is now empty).

### CUJ 3: Inspect a Failed Summary and Queue the Video Anyway

* **Given:** A video failed caption extraction or local AI analysis (`stage === "failed"`).
* **When:** The user sees the compact `Failed` pill on the collapsed card, clicks the card to expand it, reads the error message, and clicks **"Add to queue"** (on an active `youtube.com` tab) or **"Open on YouTube ↗"**.
* **Then:**
  * The expanded failed card displays the `Failed` pill, 16:9 thumbnail, title, **"Add to queue"**, **"Open on YouTube ↗"**, the full `job.error` message, and the `[⌃ Collapse] | [🗑 Remove]` footer.
  * Clicking **"Add to queue"** dispatches `ADD_TO_YOUTUBE_QUEUE` identically to a ready card; clicking **"Open on YouTube ↗"** opens the video in a new tab.

### CUJ 4: Delete a Queued or In-Progress Pending Job & Jump via Sticky Strip

* **Given:** The user has several `ready` summaries near the top of the list and 2 pending jobs (`analyzing` and `queued`) at the bottom.
* **When:** The user sees the sticky blue pending-status strip below the app header, clicks the strip to jump to the active pending card, and clicks the top-right trashcan SVG on either the `queued` or `analyzing` card.
* **Then:**
  * Clicking the pending strip smooth-scrolls the active pending card into view.
  * Pending cards do not expand when clicked, but clicking their trashcan SVG removes the job from the queue and updates the extension badge immediately.
  * If the deleted job was actively running in offscreen, its eventual offscreen completion/error response is ignored because `activeJobId` was cleared, and the next queued job proceeds normally once the offscreen worker finishes.

### CUJ 5: Enable Multi-Open Mode in Options and Toggle Back to Single-Open

* **Given:** The Side Panel is open with 1 expanded card, and the user opens the Options/Settings page.
* **When:** The user checks `"Allow expanding multiple summaries at once"`, returns to the Side Panel to expand a second and third card simultaneously (using **"Add to queue"** independently on each), and later unchecks the setting in Options.
* **Then:**
  * Checking the option saves `allowMultiExpand: true` to `chrome.storage.sync` and updates the open Side Panel immediately via `chrome.storage.sync.onChanged`.
  * Multiple cards stay open simultaneously with isolated per-card `Add to queue` states.
  * Unchecking the option immediately collapses older open cards in the Side Panel, keeping only the most recently expanded card open.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### System & Component Architecture

The Side Panel collapses from two mutually exclusive views (`MasterList` vs. `DetailView`) into one continuous view rendered by `SidePanelApp.tsx`. Shared display helpers are moved out of `MasterList.tsx` into `queue-primitives.tsx`, `DetailView.tsx` is deleted, and per-card behavior is isolated inside `QueueCard.tsx`.

```text
chrome.storage.sync (Settings)              chrome.storage.session (Queue)
   │   ▲                                       │   ▲
   │   │ saveSettings()                        │   │ single-writer persist
   │   └──────────── SettingsPanel.tsx         │   │
   │                                           │   └── entrypoints/background.ts
   ▼ onChanged                                 ▼ onChanged   ▲ DELETE_JOB /
useExtensionSettings()                    useSessionQueue()  │ CLEAR_SESSION_QUEUE
   │                                           │             │
   └──────────────────► SidePanelApp.tsx ◄─────┘─────────────┘
                         ├── Sticky Wrapper (position: sticky; top: 0; z-index: 20)
                         │    ├── <header> (Icon, Title, Clear, Settings)
                         │    └── PendingStatusStrip (when pendingJobs.length > 0;
                         │                            click -> scrollIntoView active card)
                         └── MasterList (FIFO ordered by enqueuedAt ascending)
                              └── QueueCard (keyed by job.jobId)
                                   ├── Pending card: non-clickable + top-right trash SVG
                                   └── Ready / Failed card:
                                        ├── Collapsed: 96×54 thumb, 2-line title, pill,
                                        │              top-right trash SVG, bottom-right ⌄ SVG
                                        └── Expanded:  slim top bar (pill + bordered ⌃ SVG),
                                                       16:9 full-width thumb, title + actions,
                                                       body (Summary/Timeline or job.error),
                                                       footer ([⌃ Collapse] | [🗑 Remove])
```

### 1. Expansion State & Scroll-Jump Compensation (`SidePanelApp.tsx`)

* **Ordered state:** Replace `selectedJobId: string | null` with `expandedJobIds: string[]`, where the last element is the most recently expanded card.
* **Toggle logic:**
  * Clicking an expanded card's collapse control removes `jobId` from `expandedJobIds`.
  * Clicking a collapsed `ready` (with `Boolean(job.result)`) or `failed` card:
    * When `settings.allowMultiExpand` is `false` (default): sets `expandedJobIds` to `[jobId]`.
    * When `settings.allowMultiExpand` is `true`: appends `jobId` to `expandedJobIds` (if not already present).
* **Stale ID pruning:** A `useEffect` prunes any `jobId` from `expandedJobIds` that is no longer present in `queue.jobs` or is not in an expandable stage (`(stage === "ready" && Boolean(result)) || stage === "failed"`).
* **Multi-open → single-open live switch:** When `settings.allowMultiExpand` transitions from `true` to `false` while `expandedJobIds.length > 1`, trim `expandedJobIds` to `[expandedJobIds[expandedJobIds.length - 1]]`, keeping the most recently expanded card open.
* **Scroll-jump compensation (single-open mode):** Before updating `expandedJobIds` when opening a card in single-open mode, record the target card DOM element's `getBoundingClientRect().top` in a ref (`pendingScrollAnchorRef = { jobId, previousTop }`). In `useLayoutEffect`, measure the same element's new `getBoundingClientRect().top`; if `delta = newTop - previousTop` is non-zero, call `window.scrollBy({ top: delta, behavior: "instant" })` (and fall back to `scrollIntoView({ block: "nearest" })` if off-screen). This prevents a tall card collapsing *above* the clicked card from pulling the clicked card away from the pointer.

### 2. Card Anatomy, ARIA Semantics & Focus Management (`QueueCard.tsx`)

* **No nested interactive controls:** Remove `role="button"` from the outer card container. Instead:
  * **Collapsed expandable card:** Render the card container (`position: relative`) with the 96×54 `VideoThumbnail`, title, status pill (`VerdictBadge` + optional `Fallback` pill, or compact `Failed` pill with `title={job.error}`), a semantic `<button type="button" aria-expanded={false} aria-controls={panelId} id={triggerId}>` whose `::after` pseudo-element stretches across the card for full-card clickability, a bottom-right monochrome SVG chevron (`⌄`, `aria-hidden="true"`), and a sibling top-right monochrome SVG trashcan `<button>` at `position: relative; z-index: 2` so delete clicks never trigger expansion and `<img>` is not nested inside `<button>` (preserving `SidePanelApp.test.tsx:475-480`).
  * **Expanded card:**
    1. **Slim top bar:** Left side shows the status badge(s) (`VerdictBadge` + optional `Fallback`, or `Failed` pill); right side shows a bordered rounded-square `<button type="button" aria-expanded={true} aria-controls={panelId} id={triggerId} aria-label="Collapse ...">` containing the rotated monochrome SVG chevron (`⌃`). No delete button sits in this bar.
    2. **Full-width 16:9 thumbnail:** `VideoThumbnail` with `width="100%"` and `aspect-ratio: 16 / 9; height: auto` (no fixed 180px crop/letterbox, no overlaid buttons).
    3. **Title & YouTube actions:** Full video title (`h2`, no 2-line clamp) followed by right-aligned **"Add to queue"** button and **"Open on YouTube ↗"** link. Both `ready` and `failed` cards expose these actions.
    4. **Body region (`<div id={panelId} role="region" aria-labelledby={triggerId}>`):**
       * `ready`: optional fallback banner (with `"Open Settings →"`), `SUMMARY` section (`result.directAnswer`), and `TIMELINE` section (`result.keyMoments`).
       * `failed`: error callout displaying `job.error || "Analysis failed"`.
    5. **2-column bottom footer (`display: grid; grid-template-columns: 1fr 1fr; gap: 8px`):**
       * Left: **`⌃ Collapse`** button (dark surface `#1E1F22`/`#282A2E`, border `#444746`).
       * Right: **`[trash SVG] Remove`** button (dark-red danger tint `#3D1B1A` background/border, `#F2B8B5` text/icon).
  * **Pending card (`queued` | `fetching` | `analyzing`):** Non-clickable, non-expandable card (same 96×54 thumbnail, 2-line title, pulsing dot + stage label) plus the clickable top-right monochrome SVG trashcan `<button>` (`data-testid="delete-job-${job.jobId}"`).
* **Per-card `Add to queue` async isolation:** Move `queueActionState` (`idle | adding | added | error`), `queueActionError`, `mountedRef`, `actionSeqRef`, and `resetTimerRef` from the deleted `DetailView.tsx` into `QueueCard.tsx`. Keying `QueueCard` by `job.jobId` automatically isolates concurrent multi-open requests and clears timers on unmount/delete.
* **Keyboard & focus rules:**
  * Collapsed bodies carry `inert` and `aria-hidden="true"` so `Tab` skips hidden controls.
  * Pressing `Escape` while focus is inside an expanded card collapses that card and moves focus to its header trigger `<button>`.
  * Clicking the bottom `⌃ Collapse` button collapses the card and returns focus to its trigger.
  * Deleting a card via the trashcan or `Remove` button moves focus to the next card's focusable control (or previous card if last, or the header Clear/Settings area if the queue becomes empty).

### 3. CSS Transitions & `rem` Zoom Contract (`sidepanel.css`)

* **Smooth disclosure (~180ms):** Wrap the expandable body in `.ytai-accordion-body` (`display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 180ms cubic-bezier(0.2, 0, 0, 1), opacity 150ms ease;`) with `.ytai-accordion-body[data-expanded="true"]` (`grid-template-rows: 1fr; opacity: 1;`) and `.ytai-accordion-body-inner` (`overflow: hidden; min-height: 0;`).
* **Chevron rotation:** `.ytai-chevron` rotates `transform: rotate(0deg)` (`⌄`, expand action) → `transform: rotate(180deg)` (`⌃`, collapse action) over `180ms ease`.
* **Reduced motion:** Under `@media (prefers-reduced-motion: reduce)`, set `transition: none` on `.ytai-accordion-body`, `.ytai-chevron`, and all interactive button/card classes.
* **`rem` typography contract:** All inline `style.fontSize` declarations across `SidePanelApp.tsx`, `MasterList.tsx`, `QueueCard.tsx`, `PendingStatusStrip.tsx`, and `queue-primitives.tsx` MUST use `rem` units (never `px`) so `useTabZoom` scales cleanly and `SidePanelApp.test.tsx:910-967` continues to pass.

### 4. Sticky Pending-Status Strip (`PendingStatusStrip.tsx`)

* Wrap `<header>` and `<PendingStatusStrip />` inside a single `<div style={{ position: "sticky", top: 0, zIndex: 20 }}>` in `SidePanelApp.tsx` (zero hardcoded pixel `top` offsets).
* Renders whenever `pendingJobs.length > 0`, displaying the existing hourglass SVG, `{stageLabel} · {title}`, and optional `+{queuedOnlyCount} queued`.
* Clicking the strip finds the DOM node for `activePendingJob.jobId` (`[data-testid="job-item-${activePendingJob.jobId}"]`) and calls `scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "nearest" })`.

### 5. Pending-Job Deletion in Background & Queue Store (`queue-store.ts`, `background.ts`)

* **Store update:** Replace `deleteTerminalJob(jobId)` with `deleteJob(jobId)` in `src/shared/queue-store.ts` and update its call site in `entrypoints/background.ts`.
* **Behavior:**
  * Removes any job matching `jobId` regardless of stage (`queued`, `fetching`, `analyzing`, `ready`, `failed`).
  * If `state.activeJobId === jobId`, sets `activeJobId: null`.
  * Persists to `chrome.storage.session` and returns the updated state; `background.ts` calls `syncBadge(state)` immediately.
* **In-flight offscreen safety:** `markJobStage`, `completeJob`, and `failJob` already short-circuit when `state.activeJobId !== jobId`. If the user deletes an actively analyzing job, its offscreen promise finishes silently, its stale result is dropped, and `runSingleJob`'s `finally` block resets `isOffscreenRunning = false` and calls `scheduleNextJob()` to start the next queued job.

### 6. Settings Schema & Live Sync (`types.ts`, `storage.ts`, `SettingsPanel.tsx`, `useExtensionSettings.ts`)

* **Schema (`src/shared/types.ts` & `src/shared/storage.ts`):**
  * Add `allowMultiExpand: boolean` to `ExtensionSettings`, defaulting to `false` in `DEFAULT_SETTINGS`.
  * Normalize in `getSettings()` and `saveSettings()` via `typeof value === "boolean" ? value : fallback`.
* **Options UI (`src/options/SettingsPanel.tsx`):**
  * Add a checkbox card matching the `useBuiltInAI` toggle styling: label `"Allow expanding multiple summaries at once"`, description `"Keep multiple cards open in the Side Panel instead of collapsing the previous one."`, persisted via `saveSettings({ allowMultiExpand: checked })` with `flashSavedToast()`.
* **Live Side Panel hook (`src/sidepanel/useExtensionSettings.ts`):**
  * Reads `getSettings()` on mount and subscribes to `chrome.storage.sync.onChanged` for `SETTINGS_STORAGE_KEY`.
  * Defensively checks `typeof chrome !== "undefined" && chrome.storage?.sync` (falling back to `DEFAULT_SETTINGS` without throwing when `chrome.storage.sync` is unmocked in unit tests).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Keep Master/Detail Two-Screen Navigation

* **Pros:** Zero layout refactoring of `MasterList.tsx` or `DetailView.tsx`; no scroll-jump compensation needed when switching summaries.
* **Cons:** Requires twice as many clicks to inspect multiple queued videos (open → back → locate next card), hides the rest of the queue while reading, and prevents deleting a summary directly while reading its details.
* **Reason for Rejection:** Rejected by author: inline accordion expansion reduces navigation clicks, preserves queue context, and enables direct removal after reading.

### Alternative B: Top-Right `×` Overlay Pill on the Expanded Thumbnail

* **Pros:** Keeps the delete control in the exact top-right corner of the card in both collapsed and expanded states without adding a bottom footer row.
* **Cons:** A plain `×` fails contrast on bright thumbnails unless backed by a frosted scrim; placing `×` at the top-right of an expanded panel invites accidental deletion by users expecting "close/collapse" (with no undo toast); overlays visual chrome on top of the video thumbnail.
* **Reason for Rejection:** Rejected by author: keeping the top-right of the expanded card strictly for the bordered `⌃` collapse button and placing a red-tinted `[trash SVG] Remove` button in the 2-column bottom footer alongside `⌃ Collapse` eliminates accidental deletion and keeps the 16:9 thumbnail clean.

### Alternative C: Emoji Icons (`🔺`/`🔻`, `🔼`/`🔽`, `🗑️`) or Keeping `×` for Delete

* **Pros:** Zero inline SVG markup to maintain.
* **Cons:** Red triangles (`🔺`/`🔻`) read as error/warning states on a dark background; platform emojis render with inconsistent colors and baselines across Windows, macOS, and Linux and clash with the extension's monochrome gear and hourglass SVGs; `×` is ambiguous between "collapse" and "delete."
* **Reason for Rejection:** Rejected by author: monochrome inline SVGs for the rotating chevron (`⌄`/`⌃`) and trashcan match existing Side Panel icons, scale predictably with `useTabZoom`, and make collapse vs. delete unambiguous.

### Alternative D: Sticky Per-Card Header for Tall Expanded Cards

* **Pros:** Keeps the expanded card's title and collapse control pinned at the top of the viewport while scrolling through long timelines.
* **Cons:** Stacking a third sticky layer below the sticky app header (~47px) and sticky pending-status strip (~34px) consumes ~140px+ of a narrow ~360px Side Panel, squeezing reading space and adding sticky z-index/scroll-offset complexity.
* **Reason for Rejection:** Rejected by Goldfish review and author: combining the top `⌃` button, the bottom `⌃ Collapse` footer button, and `Escape` key collapse keeps collapse reachable from both ends of tall cards without sacrificing vertical reading space.

### Alternative E: Central `Map<jobId, QueueActionState>` in `SidePanelApp.tsx`

* **Pros:** Centralizes all **"Add to queue"** state in one parent component.
* **Cons:** Forces `SidePanelApp.tsx` to track per-job sequence counters, error strings, and 2-second reset timers in manual `Map` structures and clean them up whenever jobs are deleted or cleared; triggers full-list re-renders when one card's button transitions from `"Adding…"` to `"Added ✓"`.
* **Reason for Rejection:** Rejected in favor of per-card state inside `QueueCard.tsx` keyed by `job.jobId`, which isolates concurrent multi-open requests and cleans up timers automatically on unmount.

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Performance & Animation Smoothness:** Accordion expansion/collapse uses CSS Grid `grid-template-rows` + `opacity` transitions (~180ms) and a single `useLayoutEffect` scroll-anchor adjustment in single-open mode. All transitions are disabled when `prefers-reduced-motion: reduce` is active.
* **Privacy & On-Device Invariant:** No new manifest permissions, no network calls, and no external AI APIs. `allowMultiExpand` is stored locally/synced via existing `chrome.storage.sync` (`ytAiExtensionSettings`).
* **Backward Compatibility & Rollback:** Existing users upgrading from V1.0.x have no `allowMultiExpand` key in `chrome.storage.sync`; `getSettings()` defaults it to `false` (single-open) without migration. `chrome.storage.session` schema (`SessionQueueState`) is unchanged.
* **Cross-Browser Parity:** Uses standard CSS Grid, `aspect-ratio`, `inert`, and MV3 `chrome.storage.sync.onChanged`, all supported in current Chrome and Microsoft Edge releases (verified via both `bun run build` and `bun run build:edge`).

--------------------------------------------------------------------------------

### Additional Resources

* [side-panel-queue.md](./side-panel-queue.md) — Prior V1.0 Side Panel Master/Detail queue design.
* [add-to-youtube-queue.md](./add-to-youtube-queue.md) — V1.0 "Add to queue" MAIN-world Watch Queue integration design.
* [WAI-ARIA Authoring Practices Guide — Accordion Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/)

### Future Improvements

* **Immediate Offscreen Cancellation:** If a user deletes an actively analyzing job, optionally send a cancellation signal to the offscreen worker to abort in-flight Built-in AI or ONNX inference early instead of letting the stale result be discarded on completion.
* **Undo Delete Toast:** Add a brief undo snackbar for accidental queue deletions if user feedback indicates single-click trashcan removal is still too easy to trigger.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Git Branch & Per-Goal Commit Cadence

* **Branching:** Before writing any code, create a dedicated feature branch from `main` (e.g., `git checkout -b feat/accordion-queue-v1.1.0`). Never commit implementation work directly to `main`.
* **TDD & Per-Goal Commits:** For each goal milestone below, write failing tests first, implement the minimal change to pass, run `bun test` and `bun run typecheck`, and create one Conventional Commit once all tests pass:
  1. **G6 (Settings & Live Sync):** `feat(settings): add allowMultiExpand setting and live side panel sync`
  2. **G5 (Pending-Job Deletion & Sticky Strip):** `feat(queue): allow deleting pending jobs and add sticky status strip`
  3. **G1 + G2 (Single-View Accordion, Chevron & Trashcan SVG, Expanded Footer):** `feat(sidepanel): replace master-detail with inline accordion queue`
  4. **G4 (Expandable Failed Cards with YouTube Actions):** `feat(sidepanel): make failed cards expandable with queue and youtube actions`
  5. **G3 + G7 (Transitions, Scroll-Anchor Compensation, ARIA & Focus Management):** `feat(sidepanel): add accordion transitions, scroll anchor, and keyboard focus management`
  6. **Release & Docs (`V1.1.0`):** `chore(release): bump version to 1.1.0 and update module docs`

---

### Target Files to Create, Modify, or Delete

#### 1. `src/shared/types.ts` (Modify)

* **Type / Scope:** Shared TypeScript contracts.
* **Proposed Changes:** Add `allowMultiExpand: boolean` to `ExtensionSettings`. No changes to `SessionQueueState`, `QueueJob`, or `ExtensionMessage` (`DELETE_JOB` already carries `jobId`).

#### 2. `src/shared/storage.ts` (Modify)

* **Type / Scope:** Settings persistence helper (`chrome.storage.sync`).
* **Proposed Changes:**
  * Add `allowMultiExpand: false` to `DEFAULT_SETTINGS`.
  * Normalize `allowMultiExpand` in `getSettings()` (`typeof saved?.allowMultiExpand === "boolean" ? saved.allowMultiExpand : DEFAULT_SETTINGS.allowMultiExpand`) and `saveSettings()` (`typeof partial.allowMultiExpand === "boolean" ? partial.allowMultiExpand : current.allowMultiExpand`).

#### 3. `src/shared/__tests__/storage.test.ts` (Modify)

* **Type / Scope:** Unit tests for settings storage.
* **Proposed Changes:** Update existing strict `.toEqual(...)` assertions on `DEFAULT_SETTINGS`, `getSettings()`, and `saveSettings()` to include `allowMultiExpand: false`, and add tests verifying `allowMultiExpand: true` round-trip and non-boolean fallback to `false`.

#### 4. `src/shared/queue-store.ts` (Modify)

* **Type / Scope:** Session queue state transitions (`chrome.storage.session`).
* **Proposed Changes:** Replace `deleteTerminalJob(jobId)` with `deleteJob(jobId)` that removes any job matching `jobId` regardless of stage (`queued`, `fetching`, `analyzing`, `ready`, `failed`), clears `activeJobId` to `null` if `state.activeJobId === jobId`, and persists the updated state. Existing `state.activeJobId !== jobId` guards in `markJobStage`, `completeJob`, and `failJob` remain intact so stale offscreen responses are ignored.

#### 5. `src/shared/__tests__/queue-store.test.ts` (Modify)

* **Type / Scope:** Unit tests for queue store.
* **Proposed Changes:** Update `deleteTerminalJob` tests to `deleteJob`, and add test cases verifying: (a) deleting a `queued` job removes it without disturbing `activeJobId`; (b) deleting an active `fetching`/`analyzing` job removes it and clears `activeJobId` to `null`; (c) subsequent `completeJob` / `failJob` / `markJobStage` calls for the deleted `jobId` are no-ops.

#### 6. `entrypoints/background.ts` (Modify)

* **Type / Scope:** MV3 service worker message handler.
* **Proposed Changes:** Update the `DELETE_JOB` message handler (currently calling `deleteTerminalJob(message.jobId)`) to call `deleteJob(message.jobId)` and `syncBadge(state)`.

#### 7. `entrypoints/__tests__/background.test.ts` (Modify)

* **Type / Scope:** Unit tests for background service worker.
* **Proposed Changes:** Add a test verifying `DELETE_JOB` removes a `queued` or active `fetching`/`analyzing` job, updates the extension badge count immediately, and ignores a stale offscreen completion for the deleted job.

#### 8. `src/options/SettingsPanel.tsx` (Modify)

* **Type / Scope:** Options/Settings React UI.
* **Proposed Changes:**
  * Add `allowMultiExpand` state initialized from `DEFAULT_SETTINGS.allowMultiExpand` and hydrated in the mount `useEffect` via `getSettings()`.
  * Render a checkbox card styled identically to the `useBuiltInAI` card: label `"Allow expanding multiple summaries at once"`, helper description `"Keep multiple cards open in the Side Panel instead of collapsing the previous one."`, `data-testid="allow-multi-expand-checkbox"`.
  * Persist via `saveSettings({ allowMultiExpand: checked })` and call `flashSavedToast()`.

#### 9. `src/options/__tests__/SettingsPanel.test.tsx` (Modify)

* **Type / Scope:** Unit tests for Options UI.
* **Proposed Changes:** Add tests verifying the `"Allow expanding multiple summaries at once"` checkbox renders unchecked by default, reflects stored `allowMultiExpand: true` on load, persists toggles via `chrome.storage.sync.set`, and displays the `"Saved"` toast.

#### 10. `src/sidepanel/useExtensionSettings.ts` (Create)

* **Type / Scope:** React hook for Side Panel settings consumption.
* **Proposed Changes:** Create `useExtensionSettings(): ExtensionSettings` that initializes with `DEFAULT_SETTINGS`, reads `getSettings()` on mount, and subscribes to `chrome.storage.sync.onChanged` for `SETTINGS_STORAGE_KEY`. Guard all `chrome.storage?.sync` accesses so the hook returns `DEFAULT_SETTINGS` safely when `chrome.storage.sync` is absent in tests.

#### 11. `src/sidepanel/queue-primitives.tsx` (Create)

* **Type / Scope:** Shared Side Panel presentation primitives and inline SVGs.
* **Proposed Changes:** Move `isPendingStage`, `getStageLabel`, `hasFallback`, `getDisplayTitle`, `VerdictBadge`, and `VideoThumbnail` out of `MasterList.tsx` into this module so `QueueCard.tsx` and `PendingStatusStrip.tsx` share a clean dependency graph. Update `VideoThumbnail` to accept an optional `aspectRatio` (e.g. `"16 / 9"`) for responsive full-width expanded thumbnails. Add reusable monochrome inline SVG components: `ChevronIcon` (`⌄`, rotated 180deg via CSS class when expanded), `TrashIcon` (used on collapsed/pending cards and expanded footer `Remove`), `FailedBadge` (compact red-tinted `Failed` pill with optional `title` tooltip), and `HourglassIcon` (moved from `DetailView.tsx`). Use `rem` for all inline `fontSize` declarations.

#### 12. `src/sidepanel/PendingStatusStrip.tsx` (Create)

* **Type / Scope:** Sticky pending-status bar for the single Side Panel view.
* **Proposed Changes:** Extract the blue pending-status strip from `DetailView.tsx` into a standalone component rendered inside the shared sticky header wrapper in `SidePanelApp.tsx` whenever `pendingJobs.length > 0`. Accepts `pendingJobs: QueueJob[]` and `onJumpToJob: (jobId: string) => void`. Displays `HourglassIcon`, `{stageLabel} · {title}`, and optional `+{queuedOnlyCount} queued`. Clicking calls `onJumpToJob(activePendingJob.jobId)` to smooth-scroll the active pending card into view.

#### 13. `src/sidepanel/QueueCard.tsx` (Create)

* **Type / Scope:** Accordion card component (pending, collapsed ready/failed, expanded ready/failed).
* **Proposed Changes:**
  * Accepts `job`, `isExpanded`, `onToggleExpand(jobId)`, `onCollapse(jobId)`, `onDelete(jobId)`, `onOpenOptions()`, `canAddToYouTubeQueue`, `onAddToYouTubeQueue(videoId)`, and optional `cardRef` / `triggerRef` callbacks for scroll-anchor measurement and focus management.
  * Owns per-card `Add to queue` async state (`queueActionState`, `queueActionError`, `mountedRef`, `actionSeqRef`, `resetTimerRef`), migrated from `DetailView.tsx`.
  * **Pending stage (`queued`/`fetching`/`analyzing`):** Renders non-clickable card with 96×54 thumbnail, 2-line title, pulsing dot + stage label, and top-right `TrashIcon` delete button (`data-testid="delete-job-${job.jobId}"`).
  * **Collapsed `ready` / `failed` card:** Renders 96×54 thumbnail, 2-line title, status pill (`VerdictBadge` + optional `Fallback` pill, or `FailedBadge` with `title={job.error}`), top-right `TrashIcon` button (`z-index: 2`), bottom-right `ChevronIcon` (`⌄`), and a semantic `<button aria-expanded={false} aria-controls={panelId}>` with CSS `::after` stretched hit area so the full card is clickable without nesting `<img>` or delete inside `<button>`.
  * **Expanded `ready` / `failed` card:** Renders the expanded anatomy inside the CSS Grid disclosure container:
    1. Slim top bar: status badge(s) left, bordered rounded-square `ChevronIcon` (`⌃`) collapse `<button aria-expanded={true} aria-controls={panelId}>` right (no delete button at top).
    2. Full-width 16:9 `VideoThumbnail` (clean, no overlays).
    3. Full video title + right-aligned `"Add to queue"` button and `"Open on YouTube ↗"` link (present for both `ready` and `failed` cards).
    4. `<div id={panelId} role="region" aria-labelledby={triggerId}>`: optional fallback banner + `SUMMARY` + `TIMELINE` for `ready` cards; styled error callout (`job.error || "Analysis failed"`) for `failed` cards.
    5. 2-column bottom footer: `[⌃ Collapse]` on left, red-tinted `[TrashIcon Remove]` on right.
  * Handles `Escape` key inside an expanded card to collapse and restore focus to the trigger. Uses `inert` and `aria-hidden` on collapsed bodies.

#### 14. `src/sidepanel/MasterList.tsx` (Modify)

* **Type / Scope:** Queue list container.
* **Proposed Changes:** Simplify `MasterList` to render the empty state or FIFO-sorted list of `QueueCard` components, passing `isExpanded={expandedJobIds.includes(job.jobId)}`, expand/collapse/delete handlers, `canAddToYouTubeQueue`, `onAddToYouTubeQueue`, `onOpenOptions`, and ref registration callbacks. Re-export shared helpers from `queue-primitives.tsx` only if needed by tests.

#### 15. `src/sidepanel/SidePanelApp.tsx` (Modify)

* **Type / Scope:** Top-level Side Panel controller.
* **Proposed Changes:**
  * Remove `DetailView` import, `selectedJobId`, `selectedJob`, and the `Alt+ArrowLeft` keyboard listener.
  * Add `settings = useExtensionSettings()` and `expandedJobIds: string[]`.
  * Implement single-open vs. multi-open toggle logic, stale `expandedJobIds` pruning, multi-open → single-open trimming to `expandedJobIds.at(-1)`, `useLayoutEffect` scroll-anchor compensation in single-open mode, focus restoration on collapse/delete, and `handleJumpToPendingJob` (`scrollIntoView`).
  * Wrap `<header>` and `<PendingStatusStrip />` in a single `<div style={{ position: "sticky", top: 0, zIndex: 20 }}>`.

#### 16. `src/sidepanel/sidepanel.css` (Modify)

* **Type / Scope:** Side Panel stylesheet.
* **Proposed Changes:**
  * Remove `.ytai-floating-back` rules.
  * Add CSS Grid accordion disclosure styles (`.ytai-accordion-body`, `.ytai-accordion-body[data-expanded="true"]`, `.ytai-accordion-body-inner`), stretched-trigger overlay (`.ytai-card-trigger::after`), chevron rotation (`.ytai-chevron`, `.ytai-chevron--expanded`), bordered top collapse button, bottom 2-column footer buttons (`.ytai-collapse-btn`, `.ytai-remove-btn` with dark-red danger tint), and trashcan icon hover tint.
  * Ensure all new transitions are disabled under `@media (prefers-reduced-motion: reduce)`.

#### 17. `src/sidepanel/DetailView.tsx` (Delete)

* **Type / Scope:** Obsolete second-screen Detail view.
* **Proposed Changes:** Delete file after migrating its sections (`FallbackBanner`, `Summary`, `Timeline`, `Add to queue` state machine) into `QueueCard.tsx` and `PendingStatusStrip.tsx`.

#### 18. `src/sidepanel/__tests__/SidePanelApp.test.tsx` (Modify)

* **Type / Scope:** Side Panel integration/unit test suite.
* **Proposed Changes:**
  * Extend `setupChromeMock` with optional `chrome.storage.sync` mock + `emitSettingsChange(...)` helper.
  * Remove obsolete tests for Master → Detail → Back navigation, `Alt+ArrowLeft`, and floating bottom-left Back button.
  * Update tests for: single-view accordion expand/collapse (`aria-expanded`, `aria-controls`, `role="region"`, `inert`), single-open default + scroll-anchor compensation, live `allowMultiExpand` multi-open mode + trimming to most-recently-expanded when unchecked, expanded card layout (slim top bar with bordered `⌃` and no top delete, 16:9 thumbnail, bottom `[⌃ Collapse] | [Remove]` footer), failed card compact `Failed` pill + expanded error + `Add to queue` + `Open on YouTube ↗`, pending card non-clickable + trashcan SVG delete, sticky `PendingStatusStrip` in single view + click-to-scroll, `Escape` collapse + focus restoration on collapse/delete, concurrent multi-open `Add to queue` isolation, monochrome inline SVG icons (chevron + trashcan + hourglass + settings), and preserved `rem`-only inline `fontSize` and non-nested thumbnail contracts.

#### 19. `package.json` (Modify)

* **Type / Scope:** Extension package metadata.
* **Proposed Changes:** Bump `"version"` from `"1.0.0"` to `"1.1.0"`.

#### 20. `src/sidepanel/README.md`, `src/options/README.md`, `src/shared/README.md` (Modify)

* **Type / Scope:** Module documentation.
* **Proposed Changes:** Update module inventories and architecture notes to reflect the removal of `DetailView.tsx`, addition of `QueueCard.tsx`, `PendingStatusStrip.tsx`, `queue-primitives.tsx`, `useExtensionSettings.ts`, `allowMultiExpand` in `ExtensionSettings`/`SettingsPanel.tsx`, and `deleteJob` in `queue-store.ts`.

---

### Verification Plan

* **Unit & Integration Tests:** `bun test` — all existing and new tests across `src/shared/__tests__/`, `src/options/__tests__/`, `src/sidepanel/__tests__/`, and `entrypoints/__tests__/` must pass with zero failures.
* **Type Checking:** `bun run typecheck` (`tsc --noEmit`) — zero TypeScript errors.
* **Cross-Browser MV3 Builds:** `bun run build` (Chrome) and `bun run build:edge` (Edge) — both must compile cleanly without warnings or missing entrypoint errors.
* **Manual Smoke Verification (Chrome / Edge Side Panel):**
  1. Queue 3+ videos from YouTube; verify sticky pending strip appears and clicking it scrolls to the active pending card.
  2. Delete a `queued` and an `analyzing` card via the trashcan SVG; verify immediate removal, badge decrement, and no resurrection when offscreen finishes.
  3. Expand a `ready` card; verify smooth ~180ms transition, slim top bar (`Badge` + bordered `⌃`, no delete at top), clean 16:9 thumbnail, title + `Add to queue` + `Open on YouTube ↗`, Summary/Timeline, and bottom `[⌃ Collapse] | [🗑 Remove]` footer.
  4. Expand a second card in default single-open mode; verify the first card collapses without jumping the second card away from the pointer.
  5. Toggle `"Allow expanding multiple summaries at once"` in Options; verify live multi-open in the already-open Side Panel, independent `Add to queue` states, and automatic collapse of older cards when toggled back off.
  6. Test keyboard navigation (`Tab`, `Enter`/`Space`, `Escape`, focus movement after delete), browser zoom levels (90%–150%), and `prefers-reduced-motion: reduce`.

--------------------------------------------------------------------------------

*Drafted with EGM*
