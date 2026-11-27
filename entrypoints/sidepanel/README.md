# entrypoints/sidepanel

## Overview
WXT Side Panel HTML/React entrypoint (`sidepanel.html`) registered for both Chrome and Edge MV3 builds and opened directly via `openPanelOnActionClick: true`.

## Interface
- `[index.html]` — Host HTML document with `width=device-width, initial-scale=1` viewport sizing mounting `./main.tsx`.
- `[main.tsx]` — React 19 `createRoot` bootstrap rendering `SidePanelApp` from `../../src/sidepanel/SidePanelApp`.

## Verification
- Run: `bun run test`
- Run: `bun run build` and `bun run build:edge`
