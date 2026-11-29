# entrypoints/options

## Overview
Extension options page entrypoint that mounts the React `SettingsPanel` UI into the standalone settings document (`index.html`).

## Interface
- `[index.html:div#root]` — Options page HTML entrypoint (`Local AI Summaries for YouTube — Settings`) providing the `#root` mount container and loading `./main.tsx`.
- `[main.tsx:createRoot]` — Renders `SettingsPanel` into `#root` using `react-dom/client`.

## Invariants
- `[main.tsx:createRoot]` — Requires a DOM element with `id="root"` to exist at module evaluation time (`document.getElementById("root")!`, provided by `[index.html:div#root]`).

## Side Effects
- `[main.tsx:createRoot]` — Mutates the DOM by creating a React root and rendering `<SettingsPanel />` into `#root` on module evaluation.

## Verification
- Run: `bun run test`
