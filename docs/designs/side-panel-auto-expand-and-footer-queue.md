# v1.2.1 Side Panel Triage Flow: Auto-Expand Next on Delete & Footer Queue Action

*   **Author:** Sung
*   **Status:** Proposed
*   **Date:** 2026-12-05

--------------------------------------------------------------------------------

## Overview

This design covers two v1.2.1 usability updates to the Side Panel summary list in the Local AI Summaries Chrome extension:

1.  **Auto-expand next summary on delete:** A new synced user setting (`autoExpandNextOnDelete`, enabled by default) in `SettingsPanel` so that deleting an already-expanded card in single-expand mode automatically expands the next `ready` summary card below it (falling back to the nearest `ready` card above if none exist below) and scrolls its top into view below the sticky header.
2.  **Footer `Queue` action with compact delete button:** Updating the expanded card footer from two buttons (`Collapse` / `Remove`) to three (`Collapse` / `Queue` / icon-only delete button), keeping the existing top `Add to queue` button unchanged and rendering footer-triggered queue errors inline directly below the footer.

## The Problem

Today, triaging a batch of queued YouTube video summaries in the Side Panel requires repetitive mouse travel and scrolling:

1.  **Dead end after deleting an expanded summary:** Clicking `Remove` at the bottom of an expanded card deletes that card and leaves every remaining card collapsed. To read the next summary, the user has to move the pointer back up the list, locate the next card, and click to expand it.
2.  **Round-trip scrolling to queue a video after reading:** The `Add to queue` button currently sits near the top of the expanded card (below the thumbnail and title). After reading the summary and timeline at the bottom of the card, a user who wants to watch the video must scroll back up to click `Add to queue`, then scroll back down to click `Remove`.

The proposed solution keeps the user's pointer and viewport anchored at the bottom action bar: after reading a summary, they can click `Queue` (if they want to watch the video) and click the adjacent icon-only delete button, opening the next `ready` summary directly beneath the sticky header.

## Goals

*   Add a synced boolean setting `autoExpandNextOnDelete` (default `true`) in `SettingsPanel` directly below `allowMultiExpand`, with explanatory copy stating that auto-expand is skipped when `allowMultiExpand` is enabled.
*   When `autoExpandNextOnDelete` is `true` and `allowMultiExpand` is `false`, deleting any already-expanded card (`ready` or `failed`) automatically expands the next `ready` card below it in `enqueuedAt` order, skipping pending (`queued`, `fetching`, `analyzing`) and `failed` cards; if no `ready` card exists below, expand the nearest `ready` card above.
*   Scroll the newly auto-expanded card's top into view below the sticky header (`<header>` + conditional `<PendingStatusStrip>`) without an intermediate collapsed-list flash or miscalculated scroll offset, and move keyboard focus to the newly expanded card instead of a skipped adjacent card.
*   Preserve existing behavior when deleting collapsed cards, when `allowMultiExpand` is `true`, when `autoExpandNextOnDelete` is `false`, when clicking `Clear`, or when `maxSavedSummaries` evicts older items.
*   Update the expanded card footer to three single-row controls in order: `Collapse`, `Queue`, and an icon-only delete button (retaining accessible label, tooltip, destructive styling, and delete test ID), while keeping the existing top `Add to queue` button unchanged.
*   Keep top and footer queue buttons synchronized (`idle`, `adding`, `added`, `error`, disabled state), disable the footer delete button while `adding` is in flight, and display queue errors inline directly below the footer when triggered from the footer `Queue` button (with only one `role="alert"` rendered at a time).

## Non-Goals

*   Combining `Queue` and `Remove` into a single `Queue + Remove` button.
*   Adding a new Side Panel toast overlay component.
*   Auto-expanding cards when deleting a collapsed card, clearing the queue, or evicting old summaries.
*   Auto-expanding cards when `allowMultiExpand` is enabled.
*   Auto-expanding `failed` or pending (`queued`, `fetching`, `analyzing`) cards as targets.
*   Adding a quick toggle for `autoExpandNextOnDelete` inside the Side Panel header.

## Open Questions

None.

## Critical User Journeys (CUJs)

### CUJ 1: Top-Down Triage with Queue and Delete

*   **Given:** The Side Panel has three `ready` summaries (`A`, `B`, `C`) in `enqueuedAt` order, `allowMultiExpand` is `false`, `autoExpandNextOnDelete` is `true` (default), and the active browser tab is a YouTube tab. Card `A` is expanded and scrolled to its footer.
*   **When:** The user clicks `Queue` in card `A`'s footer, sees `Added ✓`, and then clicks the footer icon-only delete button.
*   **Then:** Card `A` is removed from the session queue; card `B` expands automatically once card `A` leaves the list; the viewport scrolls so card `B`'s top bar sits below the sticky header; keyboard focus moves to card `B`'s trigger without pulling scroll away.

### CUJ 2: Bottom-Up Triage (Fallback to Nearest Ready Above)

*   **Given:** The Side Panel has `ready` cards `A`, `B`, a pending card `P` (`analyzing`), and a `ready` card `C` (bottom-most). `allowMultiExpand` is `false` and `autoExpandNextOnDelete` is `true`. Card `C` is expanded.
*   **When:** The user clicks card `C`'s footer icon-only delete button.
*   **Then:** Card `C` is removed; because no `ready` card exists below `C` and `P` is pending, `P` is skipped and card `B` (the nearest `ready` card above) expands automatically and scrolls into view below the sticky header.

### CUJ 3: Deleting an Expanded Failed Card or Skipping Failed Targets

*   **Given:** The Side Panel has `ready` card `A`, `failed` card `F`, and `ready` card `B` in order, with `allowMultiExpand` `false` and `autoExpandNextOnDelete` `true`.
*   **When:**
    *   Case 1: Card `A` is expanded and deleted -> `F` is skipped and card `B` expands.
    *   Case 2: Card `F` is expanded and deleted -> because `F` was expanded, card `B` expands automatically.
*   **Then:** `failed` cards are never auto-expanded as targets, while deleting an already-expanded `failed` card still advances to the next `ready` card.

### CUJ 4: Collapsed Delete and Multi-Expand Preservation

*   **Given:**
    *   Case 1: Card `A` is expanded and card `B` is collapsed (`allowMultiExpand` is `false`, `autoExpandNextOnDelete` is `true`).
    *   Case 2: `allowMultiExpand` is `true` and cards `A` and `B` are both expanded (even if `autoExpandNextOnDelete` is `true`).
*   **When:**
    *   Case 1: The user clicks the delete button on collapsed card `B`.
    *   Case 2: The user deletes expanded card `A`.
*   **Then:**
    *   Case 1: Card `B` is removed; card `A` remains expanded and no new card auto-expands.
    *   Case 2: Card `A` is removed; card `B` remains expanded and no additional card auto-expands.

### CUJ 5: Footer Queue Error Visibility

*   **Given:** Card `A` is expanded and scrolled to the footer on a YouTube tab whose content script fails to queue (e.g., tab needs reload).
*   **When:** The user clicks `Queue` in the footer.
*   **Then:** The card remains open, the error message renders inline directly below the footer (`role="alert"`), and no duplicate alert renders at the top of the card.

## Technical Plan (Architecture)

### 1. Settings Schema & Shared Normalization (`src/shared/types.ts`, `src/shared/storage.ts`, `src/sidepanel/useExtensionSettings.ts`)

Add `autoExpandNextOnDelete: boolean` to `ExtensionSettings` in `src/shared/types.ts` and default it to `true` in `DEFAULT_SETTINGS` (`src/shared/storage.ts`).

Today, `getSettings()` (`src/shared/storage.ts`) and `useExtensionSettings()` (`src/sidepanel/useExtensionSettings.ts`) normalize settings fields separately. To prevent default-value drift when reading existing `chrome.storage.sync` records that do not yet contain `autoExpandNextOnDelete`, export a single `normalizeSettings(raw: unknown, fallback: ExtensionSettings = DEFAULT_SETTINGS): ExtensionSettings` helper from `src/shared/storage.ts`. `getSettings()` and `useExtensionSettings()` call `normalizeSettings(raw)` (defaulting missing/invalid fields to `DEFAULT_SETTINGS`), while `saveSettings(partial)` passes the currently stored settings as `fallback` so omitted or invalid partial fields preserve existing stored values rather than resetting them to defaults.

### 2. Shared Queue Ordering & Candidate Selection (`src/sidepanel/queue-primitives.tsx`)

Extend the existing `src/sidepanel/queue-primitives.tsx` module (already imported by `MasterList.tsx`, `SidePanelApp.tsx`, and `QueueCard.tsx`) with three pure functions:

*   `sortQueueJobs(jobs: QueueJob[]): QueueJob[]` — returns a shallow copy sorted ascending by `enqueuedAt` with a deterministic `jobId` tie-breaker (`a.enqueuedAt - b.enqueuedAt || a.jobId.localeCompare(b.jobId)`), reused by `MasterList`, `SidePanelApp`, and candidate selection so rendered order and auto-expand order never diverge.
*   `isReadyJob(job: QueueJob): boolean` — returns `job.stage === "ready" && Boolean(job.result)`, reused by `SidePanelApp` and `QueueCard`.
*   `getAutoExpandCandidates(jobs: QueueJob[], deletedJobId: string): string[]` — locates `deletedJobId` in `sortQueueJobs(jobs)` and returns all other job IDs in visual priority order: IDs after `idx` in ascending order (`idx + 1 .. n - 1`), followed by IDs before `idx` in descending order (`idx - 1 .. 0`).

Returning all other job IDs in priority order (without pre-filtering by `isReadyJob` at click time) handles both concurrent eviction/deletion and cards that transition from `analyzing` to `ready` before `DELETE_JOB` settles: reconciliation filters by `isReadyJob` once against the updated `queue.jobs`.

### 3. Unified Post-Delete Reconciliation, Scroll & Focus (`src/sidepanel/SidePanelApp.tsx`)

`deleteJob(jobId)` is asynchronous (`DELETE_JOB` message -> background update -> `chrome.storage.session.onChanged`). Expanding the next card *before* `deletedJobId` leaves `queue.jobs` would measure scroll coordinates while the deleted card still occupies vertical height above it, and running reconciliation in a post-paint `useEffect` would paint an intermediate collapsed frame and skip fallback focus restoration when `expandedJobIds` does not change.

Consolidate stale-ID pruning and post-delete handling inside the existing `useLayoutEffect([queue.jobs])` and pair it with the existing `useLayoutEffect([expandedJobIds])` for post-expand scrolling:

```text
User clicks Delete on card X
  |
  v
handleDeleteJob(X)
  |-- wasExpanded = expandedJobIds.includes(X)
  |-- autoExpandCandidates = wasExpanded ? getAutoExpandCandidates(queue.jobs, X) : []
  |-- fallbackFocusJobIds = adjacent [idx+1, idx-1] (only if focus was inside card X)
  |-- store { deletedJobId: X, autoExpandCandidates, fallbackFocusJobIds } in pendingPostDeleteRef
  |-- call deleteJob(X)  [async IPC -> chrome.storage.session]
  |
  v
Competing user action before X leaves queue.jobs (Clear, manual expand/collapse)
  |-- clears pendingPostDeleteRef = null
  |
  v
queue.jobs updates (X no longer present)
  |
  v
useLayoutEffect([queue.jobs])  [runs pre-paint]
  |-- If pendingPostDeleteRef matches a removed deletedJobId:
  |     * Clear pendingPostDeleteRef = null
  |     * Re-check !settings.allowMultiExpand && settings.autoExpandNextOnDelete
  |     * Resolve targetId = first candidate still in queue.jobs passing isReadyJob(job)
  |     * If targetId found:
  |         - Set pendingAutoExpandScrollIdRef = targetId
  |         - Replace expandedJobIds with [targetId] in a single state update (flushed pre-paint)
  |     * Else:
  |         - Prune stale/non-expandable IDs from expandedJobIds
  |         - Run fallbackFocusJobIds -> settingsButtonRef focus restoration immediately
  |-- Else (eviction, Clear, or non-delete update):
  |     * Prune stale/non-expandable IDs from expandedJobIds as before
  |
  v
useLayoutEffect([expandedJobIds])  [runs after targetId commits expanded]
  |-- If pendingAutoExpandScrollIdRef is set and in expandedJobIds:
  |     1. Clear pendingAutoExpandScrollIdRef = null
  |     2. Measure sticky header container height (header + conditional PendingStatusStrip)
  |     3. Measure target card top via existing card element ref map
  |     4. Scroll by the clearance delta (honoring prefers-reduced-motion)
  |     5. Focus target card trigger with { preventScroll: true }
```

Measuring the existing sticky header wrapper ensures the scroll target clears both the top header and the conditional `PendingStatusStrip` when jobs are running. All DOM measurement, scrolling, and media-query calls use feature checks so the component remains safe under `happy-dom` tests.

### 4. Expanded Footer & Inline Error Routing (`src/sidepanel/QueueCard.tsx`)

Update the expanded card footer (rendered identically for both `ready` and `failed` expanded cards) from a 2-column grid to an asymmetric 3-column single-row grid with controls in this order:

1.  **`Collapse`** — existing neutral collapse button.
2.  **`Queue`** — shares queue action state (`idle`, `adding`, `added`, `error`), disabled state (disabled when the active tab is not a YouTube tab, `!canAddToYouTubeQueue`, or while `adding`), and queue handler with the top `Add to queue` button. Displays `"Queue"` in `idle`/`error`, `"Adding…"` in `adding`, and `"Added ✓"` in `added`.
3.  **Icon-only delete button** — compact trash icon button retaining accessible label, tooltip, and destructive styling so it fits narrow (~320px) Side Panels while staying visually distinct from `Queue`. Disabled while `queueActionState === "adding"` so an in-flight queue request cannot be unmounted mid-flight.

Track `queueErrorSource: "top" | "footer" | null` alongside `queueActionError`:

*   Top `Add to queue` invokes the queue handler with `"top"`; footer `Queue` invokes it with `"footer"`.
*   `queueErrorSource` resets to `null` at the start of each queue attempt, on success, on idle reset, on card collapse, and when `job.jobId` changes, and is set to the triggering source on failure.
*   Only one `role="alert"` mounts at a time: in the top slot when `queueErrorSource === "top"`, or directly below the expanded footer when `queueErrorSource === "footer"`.

### 5. Settings Panel Control (`src/options/SettingsPanel.tsx`)

Add a checkbox card directly below `allowMultiExpand`:

*   Label `"Auto-expand next summary after removing"` with explanatory copy stating that deleting an expanded summary opens the next `ready` summary automatically, and that this behavior is skipped when `"Allow expanding multiple summaries at once"` is enabled.
*   When `allowMultiExpand` is `true`, dim the card and show a paused status note linked to the checkbox via `aria-describedby`, while keeping the checkbox interactive and preserving the stored `autoExpandNextOnDelete` preference so turning `allowMultiExpand` back off re-enables auto-expand.

## Alternatives Considered

### Alternative A: Combined `Queue + Remove` Middle Footer Button

*   **Pros:** Reduces the "worth watching, move on" path from two clicks (`Queue`, then delete) to one click.
*   **Cons:** Creates ambiguity over whether to disable the combined button or display an error when the active tab is not YouTube (`!canAddToYouTubeQueue`), complicates in-flight cancellation if the user clicks `Collapse` or `Remove` while `ADD_TO_YOUTUBE_QUEUE` is pending, and crowds narrow (~320px) Side Panels with a 14-character button label.
*   **Reason for Rejection:** Keeping `Queue` and an icon-only delete button separate removes the disabled-state ambiguity, concurrency coupling, and narrow-width layout problems while keeping both controls adjacent at the bottom of the card.

### Alternative B: Wrapping to the Top-Most `ready` Card When Deleting the Bottom-Most `ready` Card

*   **Pros:** Emulates a circular queue starting again from the oldest item at the top.
*   **Cons:** Teleports the viewport across the entire list when deleting from the bottom, reverses reading direction mid-session for bottom-up triage (item 10 -> item 1 -> item 2), and diverges from the existing `idx + 1` then `idx - 1` keyboard focus fallback in `SidePanelApp.tsx`.
*   **Reason for Rejection:** Falling back to the nearest `ready` card above preserves spatial locality, supports both top-down and bottom-up triage, and matches existing focus restoration.

### Alternative C: Side Panel Toast Overlay (or Reusing `src/content/toast.ts`) for Footer Queue Errors

*   **Pros:** Visually mirrors the YouTube-page `"Queued for AI summary"` toast and stays fixed at the bottom of the Side Panel regardless of scroll position.
*   **Cons:** `src/content/toast.ts` injects into the YouTube webpage DOM and cannot render when the YouTube tab is inactive or unready (`chrome.tabs.sendMessage` fails). Building a separate fixed-position Side Panel toast component adds overlay/z-index/timer code when an inline alert directly beneath the footer already solves visibility.
*   **Reason for Rejection:** Rendering the existing inline error alert directly below `expanded-footer` keeps error feedback co-located with the clicked `Queue` button without introducing a new toast overlay subsystem.

### Alternative D: Centralized Expansion Policy / Strategy Helper or Single `expandMode` Enum

*   **Pros:** A centralized policy helper isolates flag-interaction branching in one module; a single `expandMode` enum (`"single" | "single-auto-next" | "multi"`) makes invalid combinations unrepresentable in TypeScript and removes the paused checkbox state in `SettingsPanel`.
*   **Cons:** With only two interacting accordion flags today, a strategy abstraction adds indirection without immediate payoff; replacing the booleans with an `expandMode` enum requires a `chrome.storage.sync` schema migration with cross-device version-skew risk (devices on v1.2.0 would ignore `expandMode`) and forgets the user's auto-expand preference when switching from `"multi"` back to single mode.
*   **Reason for Rejection:** Flat booleans (`allowMultiExpand`, `autoExpandNextOnDelete`) with direct `if` guards keep storage backward-compatible, preserve independent preferences, and minimize diff size; a policy helper or enum can be introduced later if additional interacting accordion flags are added.

### Alternative E: Quick Auto-Expand Toggle in the Side Panel Header

*   **Pros:** Lets users toggle auto-expand without opening the Options page.
*   **Cons:** Adds a third control to the narrow (~320px) Side Panel header alongside `Clear` and the Settings button for an infrequently changed preference.
*   **Reason for Rejection:** Header horizontal space in a ~320px Side Panel is constrained; placing the toggle in `SettingsPanel` directly below `allowMultiExpand` avoids crowding the header while co-locating it with the related accordion setting.

### Alternative F: Auto-Expanding on Collapsed Deletes or When `allowMultiExpand` Is Enabled

*   **Pros:** Applies auto-expand uniformly across all delete actions.
*   **Cons:** Pruning collapsed cards would unexpectedly open other `ready` summaries; auto-expanding when `allowMultiExpand` is enabled would alter existing multi-expand workflows.
*   **Reason for Rejection:** Collapsed deletes must not open other cards, and enabling `allowMultiExpand` must preserve existing multi-expand behavior.

## Risks & Mitigations

*   **Fire-and-forget `DELETE_JOB` IPC & stale post-delete ref:** `useSessionQueue.deleteJob` intentionally swallows IPC errors when the background worker is waking up, so a failed delete could leave `pendingPostDeleteRef` armed if not cleared. **Mitigation:** Clear `pendingPostDeleteRef` on competing user actions (`Clear`, manual expand/collapse) and immediately upon reconciliation when `deletedJobId` leaves `queue.jobs`; re-verify `!settings.allowMultiExpand && settings.autoExpandNextOnDelete` during reconciliation.
*   **In-flight `Queue` vs. adjacent delete button race:** Clicking delete while `ADD_TO_YOUTUBE_QUEUE` is pending would unmount `QueueCard` and silently discard any queue error. **Mitigation:** Disable the footer icon-only delete button while `queueActionState === "adding"`.
*   **Accidental deletion next to `Queue` with no undo:** Placing delete adjacent to `Queue` increases misclick risk. **Mitigation:** Keep the delete button visually distinct via compact icon-only trash shape, destructive red styling, and an `8px` grid gap from `Queue`.
*   **Narrow Side Panel (~320px) layout wrapping & bottom scroll clamping:** Three controls on a single row can wrap or shift horizontally at 320px / 125% zoom, and cards near the bottom of the list cannot scroll past the viewport bottom. **Mitigation:** Enforce `white-space: nowrap`, `min-width: 0`, and `rem` font sizes on footer controls; verify single-line layout manually at 320px width and 125% zoom; allow natural browser scroll clamping when near the bottom.

## Non-Functional Requirements

*   **Backward Compatibility & Storage Sync:** Existing `chrome.storage.sync` records from v1.2.0 and earlier do not contain `autoExpandNextOnDelete`. Shared `normalizeSettings()` in `src/shared/storage.ts` defaults missing or non-boolean values to `true` without mutating or breaking older fields (`useBuiltInAI`, `maxSavedSummaries`, `allowMultiExpand`).
*   **Accessibility & Reduced Motion:**
    *   The icon-only delete button retains `aria-label="Remove <title>"` and `title="Remove"`.
    *   Only one `role="alert"` element mounts for queue errors at a time (either top or footer), preventing duplicate screen-reader announcements.
    *   Post-delete focus moves to the auto-expanded card's trigger with `{ preventScroll: true }` so keyboard focus and visual scroll stay aligned.
    *   Auto-expand scrolling honors `prefers-reduced-motion: reduce` (`behavior: "auto"` instead of `"smooth"`).
    *   The `SettingsPanel` paused note links to the checkbox via `aria-describedby` and preserves WCAG AA text contrast in the dimmed state.
*   **Privacy & On-Device Execution:** No external network calls or external AI APIs are added; all state remains inside `chrome.storage.sync`, `chrome.storage.session`, and local extension UI.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Delivery Workflow & Milestones

1.  **Branch setup:** Create a dedicated feature branch (e.g., `feat/v1.2.1-sidepanel-triage-flow`) while preserving any existing uncommitted working-tree changes. Do not commit or push without explicit approval.
2.  **Test-driven milestones:** Execute in four milestones — write failing tests first, implement the minimal change to pass, run the milestone's targeted test command, and update the corresponding directory `README.md` (when included in the milestone) before advancing:
    *   **Milestone 1 — Settings schema & shared normalization** (Items 1–7): `bun test src/shared/__tests__/storage.test.ts src/sidepanel/__tests__/useExtensionSettings.test.ts entrypoints/__tests__/background.test.ts`
    *   **Milestone 2 — Shared queue helpers** (Items 8–10): `bun test src/sidepanel/__tests__/queue-primitives.test.ts`
    *   **Milestone 3 — `SidePanelApp` post-delete reconciliation, scroll, and focus** (Items 11, 14, 15): `bun test src/sidepanel/__tests__/SidePanelApp.test.tsx`
    *   **Milestone 4 — `QueueCard` 3-button footer, `SettingsPanel` toggle, and root docs** (Items 12–13, 14–15 footer updates, 16–19): `bun test src/sidepanel/__tests__/SidePanelApp.test.tsx src/options/__tests__/SettingsPanel.test.tsx`

### Target Files to Create/Modify

#### 1. `src/shared/types.ts` (Modify)

*   **Type / Scope**: Shared TypeScript schema
*   **Proposed Changes**: Add `autoExpandNextOnDelete: boolean` to `ExtensionSettings`.

#### 2. `src/shared/storage.ts` (Modify)

*   **Type / Scope**: Settings persistence & normalization
*   **Proposed Changes**:
    *   Add `autoExpandNextOnDelete: true` to `DEFAULT_SETTINGS`.
    *   Export `normalizeSettings(raw: unknown, fallback: ExtensionSettings = DEFAULT_SETTINGS): ExtensionSettings` that returns `{ ...fallback }` when `!raw || typeof raw !== "object"`, normalizes `useBuiltInAI`, `maxSavedSummaries`, `allowMultiExpand`, and `autoExpandNextOnDelete`, and falls back to `fallback.<field>` for missing or invalid values. Compute `maxSavedSummaries` as `typeof saved.maxSavedSummaries === "number" && Number.isFinite(saved.maxSavedSummaries) ? clampMaxSavedSummaries(saved.maxSavedSummaries) : fallback.maxSavedSummaries` (or add a `fallbackValue = DEFAULT_SETTINGS.maxSavedSummaries` parameter to `clampMaxSavedSummaries`) so omitted or non-finite values preserve `fallback.maxSavedSummaries` instead of resetting to `100`.
    *   Update `getSettings()` to delegate to `normalizeSettings(data[SETTINGS_STORAGE_KEY])`.
    *   Update `saveSettings(partial)` to merge via `normalizeSettings(partial, current)` so omitted or invalid fields in `partial` preserve `current` stored values instead of resetting to `DEFAULT_SETTINGS`.

#### 3. `src/shared/__tests__/storage.test.ts` (Modify)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**:
    *   Update existing exact `.toEqual(...)` assertions (lines 40–151) to include `autoExpandNextOnDelete: true`.
    *   Add test cases verifying `DEFAULT_SETTINGS.autoExpandNextOnDelete === true`, `normalizeSettings()` defaulting missing/invalid values to `fallback`, `getSettings()` backward compatibility on v1.2.0 storage records without the key, and `saveSettings({ autoExpandNextOnDelete: false })` round-tripping without altering other fields (and preserving `false` when subsequent partial saves omit `autoExpandNextOnDelete`).

#### 4. `src/shared/README.md` (Modify)

*   **Type / Scope**: Module documentation
*   **Proposed Changes**: Document `autoExpandNextOnDelete` in `ExtensionSettings` and the exported `normalizeSettings` helper in `storage.ts`.

#### 5. `src/sidepanel/useExtensionSettings.ts` (Modify)

*   **Type / Scope**: Side Panel React hook
*   **Proposed Changes**: Remove the duplicated local `normalizeSettings` helper and import `normalizeSettings` from `../shared/storage` so live `chrome.storage.sync.onChanged` updates inherit `autoExpandNextOnDelete` normalization.

#### 6. `src/sidepanel/__tests__/useExtensionSettings.test.ts` (Modify)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**:
    *   Update existing exact `.toEqual(...)` assertions (lines 125–158) to include `autoExpandNextOnDelete: true`.
    *   Verify the hook defaults `autoExpandNextOnDelete` to `true` when absent from storage and reacts live to `chrome.storage.sync.onChanged` updates toggling `autoExpandNextOnDelete`.

#### 7. `entrypoints/__tests__/background.test.ts` (Modify)

*   **Type / Scope**: Background integration tests
*   **Proposed Changes**: Update the `env.emitSyncChange(...)` payload at line 583 to include `autoExpandNextOnDelete: true` so the `ExtensionSettings` argument continues to satisfy `tsc --noEmit` in Milestone 1.

#### 8. `src/sidepanel/queue-primitives.tsx` (Modify)

*   **Type / Scope**: Shared Side Panel queue helpers
*   **Proposed Changes**: Export three pure functions alongside existing queue primitives:
    *   `sortQueueJobs(jobs: QueueJob[]): QueueJob[]` — returns a shallow copy sorted ascending by `enqueuedAt` with tie-breaker `a.jobId.localeCompare(b.jobId)`.
    *   `isReadyJob(job: QueueJob): boolean` — returns `job.stage === "ready" && Boolean(job.result)`.
    *   `getAutoExpandCandidates(jobs: QueueJob[], deletedJobId: string): string[]` — locates `deletedJobId` in `sortQueueJobs(jobs)` and returns all other job IDs after `deletedJobId` in ascending `enqueuedAt` order followed by all other job IDs before `deletedJobId` in descending `enqueuedAt` order (returning `[]` if `deletedJobId` is not found).

#### 9. `src/sidepanel/__tests__/queue-primitives.test.ts` (Create)

*   **Type / Scope**: Unit tests
*   **Proposed Changes**: Test `sortQueueJobs` (including equal-`enqueuedAt` tie-breaking by `jobId`), `isReadyJob`, and `getAutoExpandCandidates` across: deleting top/middle/bottom cards, ordering candidates below ascending then above descending, preserving pending/failed IDs in candidate order for reconciliation-time filtering, empty/single-card lists, and unknown `deletedJobId`.

#### 10. `src/sidepanel/MasterList.tsx` (Modify)

*   **Type / Scope**: Side Panel list component
*   **Proposed Changes**: Replace the inline `[...jobs].sort((a, b) => a.enqueuedAt - b.enqueuedAt)` (line 68) with `sortQueueJobs(jobs)` imported from `./queue-primitives`.

#### 11. `src/sidepanel/SidePanelApp.tsx` (Modify)

*   **Type / Scope**: Side Panel root controller
*   **Proposed Changes**:
    *   Import `sortQueueJobs`, `isReadyJob`, and `getAutoExpandCandidates` from `./queue-primitives`, and reuse `isReadyJob` in `isExpandableJob` (line 24) and `sortQueueJobs` in `pendingJobs` (line 206) and `handleDeleteJob` (line 125).
    *   Add `stickyHeaderRef` attached to the sticky top wrapper (`<header>` + `<PendingStatusStrip>`).
    *   Replace `pendingFocusAfterDeleteRef` and the `useEffect([queue.jobs])` pruning effect (lines 69–78) with a unified `pendingPostDeleteRef` typed as `{ deletedJobId: string; autoExpandCandidates: string[]; fallbackFocusJobIds: string[] | null } | null` and a single `pendingAutoExpandScrollIdRef: string | null`.
    *   Wrap `clearAll` from `useSessionQueue()` in `handleClearAll = useCallback(() => { pendingPostDeleteRef.current = null; pendingAutoExpandScrollIdRef.current = null; clearAll(); }, [clearAll])` and wire `handleClearAll` to `clear-queue-button`'s `onClick`. Clear both `pendingPostDeleteRef.current = null` and `pendingAutoExpandScrollIdRef.current = null` in `handleToggleExpand` and `handleCollapse`.
    *   In `handleDeleteJob(jobId)` (with `useCallback` dependencies `[deleteJob, expandedJobIds, queue.jobs]`):
        *   Compute `wasExpanded = expandedJobIds.includes(jobId)` and `autoExpandCandidates = wasExpanded ? getAutoExpandCandidates(queue.jobs, jobId) : []`.
        *   Compute `fallbackFocusJobIds` via `sortQueueJobs(queue.jobs)` when focus is inside `cardEl`; otherwise set `fallbackFocusJobIds = null` (so non-focused deletes are distinct from deleting the last focused card where `fallbackFocusJobIds` is `[]`).
        *   Arm `pendingPostDeleteRef.current = { deletedJobId: jobId, autoExpandCandidates, fallbackFocusJobIds }` only when `autoExpandCandidates.length > 0 || fallbackFocusJobIds !== null`, then call `deleteJob(jobId)`.
    *   In the existing `useLayoutEffect` (pre-paint, updating dependencies to `[queue.jobs, settings.allowMultiExpand, settings.autoExpandNextOnDelete]`, or reading settings via a render-updated `settingsRef` to keep `[queue.jobs]`):
        *   **Branch 1 — Matching delete with auto-expand target:** When `pendingPostDeleteRef.current` is set and `deletedJobId` is no longer in `queue.jobs`, clear `pendingPostDeleteRef.current = null`. Check `!settings.allowMultiExpand && settings.autoExpandNextOnDelete` and find the first `autoExpandCandidates` entry still in `queue.jobs` passing `isReadyJob(job)`. If found, set `pendingAutoExpandScrollIdRef.current = targetId`, replace `expandedJobIds` with `[targetId]` in a single state update, and `return`.
        *   **Branch 2 — Matching delete without auto-expand:** If `pending` was just cleared (auto-expand disabled or no `ready` target), run existing stale-ID pruning on `expandedJobIds` and, only when `pending.fallbackFocusJobIds !== null`, execute the `fallbackFocusJobIds` -> `settingsButtonRef` focus restoration synchronously.
        *   **Branch 3 — Non-delete update or pending delete still present:** When `pendingPostDeleteRef.current` is `null` or `deletedJobId` is still in `queue.jobs`, run existing stale-ID pruning on `expandedJobIds` only (without clearing `pendingPostDeleteRef` or restoring focus).
    *   In the existing `useLayoutEffect([expandedJobIds])`:
        *   When `pendingAutoExpandScrollIdRef.current` is non-null, capture `targetId` and unconditionally clear `pendingAutoExpandScrollIdRef.current = null`; if `targetId` is not in `expandedJobIds`, `return`.
        *   Read `cardEl = cardElementsRef.current.get(targetId)`. Guard `typeof cardEl?.getBoundingClientRect === "function"`, `typeof stickyHeaderRef.current?.getBoundingClientRect === "function"`, `typeof window.scrollBy === "function"`, and `typeof window.matchMedia === "function"` for `happy-dom`.
        *   Compute `stickyHeight = stickyHeaderRef.current?.getBoundingClientRect().height ?? 0` and `delta = cardEl.getBoundingClientRect().top - (stickyHeight + 10)`, call `window.scrollBy({ top: delta, behavior: reducedMotion ? "auto" : "smooth" })` when `delta !== 0`, and focus `triggerElementsRef.current.get(targetId)?.focus({ preventScroll: true })`.

#### 12. `src/sidepanel/QueueCard.tsx` (Modify)

*   **Type / Scope**: Side Panel card component
*   **Proposed Changes**:
    *   Reuse `isReadyJob(job)` from `./queue-primitives` at line 240.
    *   Add `queueErrorSource: "top" | "footer" | null` state. Call `setQueueErrorSource(null)` at the start of `handleAddToQueue`, on `response.ok`, on idle reset, on card collapse, and on `job.jobId` change; call `setQueueErrorSource(source)` in both `!response.ok` and `catch` branches.
    *   Keep the top `Add to queue` button unchanged except passing `"top"` to `handleAddToQueue`; render the top `add-to-queue-error` alert only when `queueErrorSource === "top"`.
    *   Update `expanded-footer` (rendered identically for both `ready` and `failed` expanded cards) to `display: "grid"`, `gridTemplateColumns: "1fr 1fr auto"`, `gap: 8` with three single-row buttons in order:
        1.  `Collapse` (`data-testid="footer-collapse-job-<jobId>"`, `className="ytai-btn ytai-collapse-btn"`, `fontSize: "0.75rem"`, `whiteSpace: "nowrap"`, `minWidth: 0`, `#282A2E` / `#E3E3E3`, `ChevronIcon`).
        2.  `Queue` (`data-testid="footer-add-to-youtube-queue-button"`, `className="ytai-btn"`, `fontSize: "0.75rem"`, `whiteSpace: "nowrap"`, `minWidth: 0`, shares `isQueueButtonDisabled`, `aria-busy`, tooltip, and `queueActionState` styling including `#1B3B2B` / `#6DD58C` green tint for `"Added ✓"`; labels `"Queue"` / `"Adding…"` / `"Added ✓"`, invokes `handleAddToQueue("footer")`).
        3.  Icon-only delete button (`data-testid="delete-job-<jobId>"`, `aria-label="Remove <title>"`, `title="Remove"`, `disabled={queueActionState === "adding"}`, inline `cursor: queueActionState === "adding" ? "not-allowed" : "pointer"`, `.ytai-remove-btn` destructive red styling `#3D1B1A` / `#F2B8B5` / `#6E2C2A` with `TrashIcon` and minimum 32px × 32px hit target via `minWidth`/`minHeight` or padding).
    *   Render `<div role="alert" data-testid="add-to-queue-error">` (using `fontSize: "0.75rem"`, matching `assertAllInlineFontSizesUseRem`) directly below `expanded-footer` when `queueActionState === "error" && queueActionError && queueErrorSource === "footer"`.

#### 13. `src/sidepanel/sidepanel.css` (Modify)

*   **Type / Scope**: Side Panel stylesheet
*   **Proposed Changes**: Update `.ytai-remove-btn:hover` to `.ytai-remove-btn:hover:not(:disabled)` and add `.ytai-remove-btn:disabled { opacity: 0.45; cursor: not-allowed !important; }` (matching `.ytai-btn:disabled`) so the footer icon-only delete button visually reflects its disabled state while `queueActionState === "adding"`.

#### 14. `src/sidepanel/__tests__/SidePanelApp.test.tsx` (Modify)

*   **Type / Scope**: Integration tests
*   **Proposed Changes**:
    *   Update existing expanded-footer assertions (lines 590, 685–699) from `"1fr 1fr"` and visible `"Remove"` text to `"1fr 1fr auto"`, `footer-add-to-youtube-queue-button`, and icon-only `delete-job-<jobId>` (`aria-label="Remove <title>"`, `title="Remove"`).
    *   Add tests covering:
        *   Deleting an expanded card in single-expand mode auto-expands the next `ready` card below, scrolls using sticky header offset (`stickyHeight + 10`), and focuses its trigger with `{ preventScroll: true }`.
        *   Deleting the bottom-most expanded card falls back to the nearest `ready` card above (skipping pending and `failed` items).
        *   Deleting an expanded `failed` card auto-expands the next `ready` card.
        *   Deleting a collapsed card does not auto-expand another card or alter currently expanded cards, preserves fallback focus restoration when focus was inside the card, and does not steal focus to Settings when focus was outside the card.
        *   Deleting an expanded card when `allowMultiExpand` is `true` or `autoExpandNextOnDelete` is `false` does not auto-expand.
        *   Deleting the only `ready` card leaves `expandedJobIds` empty and restores fallback focus when focus was inside the card.
        *   Competing user actions (`Clear`, manual expand/collapse) while `DELETE_JOB` is in flight cancel pending auto-expand.
        *   Expanded footer renders `Collapse` / `Queue` / icon-only delete button in order; clicking footer `Queue` syncs state with top `Add to queue` (`Adding…` -> `Added ✓`) and disables the icon-only delete button while `adding`; footer `Queue` failure renders a single `role="alert"` below `expanded-footer` and none at the top; top `Add to queue` failure keeps its single `role="alert"` at the top.

#### 15. `src/sidepanel/README.md` (Modify)

*   **Type / Scope**: Module documentation
*   **Proposed Changes**: Document `sortQueueJobs`, `isReadyJob`, and `getAutoExpandCandidates` in `queue-primitives.tsx`, the unified pre-paint post-delete auto-expand/scroll/focus lifecycle in `SidePanelApp.tsx`, and the 3-button expanded footer + error placement in `QueueCard.tsx`.

#### 16. `src/options/SettingsPanel.tsx` (Modify)

*   **Type / Scope**: Options UI component
*   **Proposed Changes**:
    *   Add `autoExpandNextOnDelete` state initialized from `DEFAULT_SETTINGS.autoExpandNextOnDelete`, hydrated via `getSettings()`, and saved via `saveSettings({ autoExpandNextOnDelete: checked })` with the existing `✓ Saved` toast.
    *   Render the checkbox card (`data-testid="auto-expand-next-card"`) directly below `allowMultiExpand` with:
        *   Checkbox `<input type="checkbox" data-testid="auto-expand-next-checkbox">` (remains interactive—no `disabled` attribute—when `allowMultiExpand` is `true`, and sets `aria-describedby={allowMultiExpand ? "auto-expand-next-paused-note" : undefined}`).
        *   Title `"Auto-expand next summary after removing"`.
        *   Description `"Automatically open the next ready summary after removing an expanded card. Skipped when 'Allow expanding multiple summaries at once' is enabled."`
        *   When `allowMultiExpand` is `true`, dim the card (`opacity: 0.72`, or adjusted text/border tokens if needed so title, description, and paused note each maintain ≥ 4.5:1 WCAG AA contrast) and render `<div id="auto-expand-next-paused-note" data-testid="auto-expand-next-paused-note">Paused while multiple expanded summaries are enabled</div>` without changing the persisted `autoExpandNextOnDelete` boolean.

#### 17. `src/options/__tests__/SettingsPanel.test.tsx` (Modify)

*   **Type / Scope**: Component unit tests
*   **Proposed Changes**: Verify `autoExpandNextOnDelete` defaults to checked, persists toggled state via `saveSettings`, renders the explanatory description, and displays the paused state (`auto-expand-next-paused-note`, dimmed `auto-expand-next-card`, `aria-describedby`) when `allowMultiExpand` is enabled while keeping the checkbox interactive and preserving its value.

#### 18. `src/options/README.md` (Modify)

*   **Type / Scope**: Module documentation
*   **Proposed Changes**: Document the `autoExpandNextOnDelete` checkbox and its paused state when `allowMultiExpand` is enabled.

#### 19. `README.md` (Modify)

*   **Type / Scope**: Root project documentation
*   **Proposed Changes**: Update stale `"Master/Detail"` / `"Detail-view"` references (lines 3, 78) alongside the `Use it` (lines 40–41) and `System Overview` (line 81) sections to reflect the accordion Side Panel cards, expanded footer controls (`Collapse`, `Queue`, icon-only delete button), and the Options settings (`useBuiltInAI`, `maxSavedSummaries`, `allowMultiExpand`, and `autoExpandNextOnDelete`).

### Verification Plan

*   **Unit & Integration Tests:** `bun test` (must pass all existing and new tests, including `storage.test.ts`, `useExtensionSettings.test.ts`, `background.test.ts`, `queue-primitives.test.ts`, `SidePanelApp.test.tsx`, and `SettingsPanel.test.tsx`).
*   **Type Checking:** `bun run typecheck` (`tsc --noEmit`, zero errors).
*   **Build Verification:** `bun run build` (`wxt build`, exits 0 with zero build errors).
*   **Manual UI Verification (Chrome / Edge Side Panel):**
    *   Verify the 3-button expanded footer (`Collapse` / `Queue` / icon-only delete button) stays single-line with no horizontal layout shift at 320px width and 125% zoom across `"Queue"`, `"Adding…"`, and `"Added ✓"`.
    *   Verify top-down triage, bottom-up fallback to nearest `ready` above, sticky header scroll clearance (both with and without `PendingStatusStrip` visible), collapsed-card delete, `allowMultiExpand` override, and footer `Queue` error visibility below the footer.
    *   Verify dimmed `auto-expand-next-card` title, description, and paused note in `SettingsPanel` maintain ≥ 4.5:1 WCAG AA contrast when `allowMultiExpand` is enabled.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
