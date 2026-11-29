# entrypoints/sidepanel

## Overview
WXT Side Panel HTML/React entrypoint (`sidepanel.html`) registered for both Chrome and Edge MV3 builds and opened directly via `openPanelOnActionClick: true`.

## Interface
- `[index.html:div#root]` — Side Panel HTML entrypoint (`Local AI Summaries for YouTube`) with `width=device-width, initial-scale=1` viewport sizing providing the `#root` mount container and loading `./main.tsx`.
- `[main.tsx:createRoot]` — Renders `SidePanelApp` from `../../src/sidepanel/SidePanelApp` into `#root` using `react-dom/client`.

## Invariants
- `[main.tsx:createRoot]` — Requires a DOM element with `id="root"` to exist at module evaluation time (`document.getElementById("root")!`, provided by `[index.html:div#root]`).

## Side Effects
- `[main.tsx:createRoot]` — Mutates the DOM by creating a React root and rendering `<SidePanelApp />` into `#root` on module evaluation.

## Verification
- Run: `bun run test`
- Run: `bun run build` and `bun run build:edge`
