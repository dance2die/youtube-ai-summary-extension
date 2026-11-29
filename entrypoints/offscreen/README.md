# entrypoints/offscreen

## Overview
Offscreen document entrypoint that hosts the on-device video analysis pipeline in a hidden extension document (`offscreen.html`), emits live `ANALYSIS_PROGRESS` ticks, and resolves `RUN_OFFSCREEN_ANALYSIS` requests from the background service worker.

## Interface
- `[index.html:script]` — Offscreen HTML entrypoint (`YouTube AI Offscreen Worker`) that loads `./main.ts` as an ES module.
- `[main.ts:chrome.runtime.onMessage]` — Runtime message listener handling `ExtensionMessage` payloads with `type === "RUN_OFFSCREEN_ANALYSIS"` (keyed by `jobId`), emitting fire-and-forget `ANALYSIS_PROGRESS` (`"fetching"` / `"analyzing"`) messages, and replying asynchronously via `sendResponse` with `ANALYSIS_RESULT` or `ANALYSIS_ERROR`.

## Invariants
- `[main.ts:chrome.runtime.onMessage]` — Ignores any `ExtensionMessage` whose `type` is not `"RUN_OFFSCREEN_ANALYSIS"` by returning `false`.
- `[main.ts:chrome.runtime.onMessage]` — Returns `true` for `"RUN_OFFSCREEN_ANALYSIS"` messages to keep the Chrome message channel open for the asynchronous `sendResponse` callback.
- `[main.ts:chrome.runtime.onMessage]` — Normalizes rejected non-`Error` values with `String(err)` when returning `ANALYSIS_ERROR` keyed by `jobId`.

## Side Effects
- `[main.ts:chrome.runtime.onMessage]` — Registers a `chrome.runtime.onMessage` listener on module load.
- `[main.ts:analyzeVideoPipeline]` — Invokes `analyzeVideoPipeline` with `message.video`, `message.settings`, an `onProgress` callback that dispatches `ANALYSIS_PROGRESS`, and optional `message.prefetchedVideoData`, then sends `ANALYSIS_RESULT` or `ANALYSIS_ERROR` via `sendResponse`.

## Verification
- Run: `bun run test`
