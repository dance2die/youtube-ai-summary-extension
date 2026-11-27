# src

## Overview
Groups the extension's core TypeScript and React modules across YouTube page integration, Side Panel UI, offscreen on-device AI analysis, options UI, and shared contracts.

## Subdirectories & Boundaries
- Content: [./content/README.md](./content/README.md) - YouTube DOM scraping, video metadata caching, 3-dot popup menu injection, and Shadow-DOM queue/duplicate toast notifications.
- Side Panel: [./sidepanel/README.md](./sidepanel/README.md) - Isolated React Master/Detail Side Panel UI reading `chrome.storage.session`, syncing active-tab zoom scaling (`useTabZoom.ts`), and dispatching `DELETE_JOB` / `CLEAR_SESSION_QUEUE` messages.
- Offscreen: [./offscreen/README.md](./offscreen/README.md) - On-device video analysis pipeline combining local ONNX Runtime configuration (`onnx-runtime.ts`), YouTube caption/chapter fetching, Desert Ant Gist/Voz/extractive selection, optional Browser Built-in Prompt API synthesis, and `open-jev` verdicts with per-video fallback provenance.
- Options: [./options/README.md](./options/README.md) - Extension options page UI for toggling Built-in AI, configuring `maxSavedSummaries`, inspecting Prompt API status, and copying browser flag URLs.
- Shared: [./shared/README.md](./shared/README.md) - Shared TypeScript domain and messaging contracts, deterministic title intent/language classifier, `chrome.storage.sync` settings persistence, `chrome.storage.session` queue store, YouTube URL/thumbnail helpers, and YouTube Innertube DNR header rule (`youtube-dnr.ts`).
