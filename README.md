# Local AI Summaries for YouTube

A Chrome/Edge extension prototype that queues YouTube video cards and displays on-device summaries, verdicts, and key moments in a **Side Panel** (Accordion Queue feed). It uses YouTube captions and description chapters, local extractive analysis, `open-jev` verdicts, and an optional browser-provided on-device language model.

> **Prototype:** Outputs can be incomplete or wrong. Browser AI is optional and off by default. Whenever Browser Built-in AI is disabled/unavailable, captions are missing, or `open-jev` falls back, the Side Panel displays an explicit per-video fallback badge and reason banner. Verdicts are experimental heuristics, **not fact-checks** (numeric bait scores have been removed). Planned type-aware output templates are not implemented yet; see the [specification](docs/specs/video-type-aware-insights/requirements.md) and [Side Panel design](docs/designs/side-panel-queue.md).

## Install

Download directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/local-ai-summaries-for-yo/chhfmbldcnlbokehofmkkaegdamiploo)** (compatible with Chrome and Chromium-based browsers like Edge).

## Setup & usage video

Watch the walkthrough video to see how to set up browser built-in local AI and use the extension:

[![Local AI Setup & Usage Walkthrough](https://img.youtube.com/vi/ewkbGZfSX2Y/hqdefault.jpg)](https://www.youtube.com/watch?v=ewkbGZfSX2Y)

[Watch on YouTube](https://www.youtube.com/watch?v=ewkbGZfSX2Y)

## Install from source

Prerequisites: [Bun](https://bun.sh/), a desktop Chrome or Edge browser, and a working internet connection for package installation and YouTube data. Browser model support depends on the browser version and device.

From the repository root:

```sh
bun install
bun run build        # Chrome: .output/chrome-mv3
bun run build:edge   # Edge:   .output/edge-mv3
```

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Enable **Developer mode**, choose **Load unpacked**, and select the corresponding output directory above.
3. After rebuilding, reload the extension on that page and refresh open YouTube tabs. Loading the wrong output directory can leave an older build active.

## Use it

1. Open YouTube (e.g., the homepage or search feed).
2. On a supported video card, either open its **⋮** menu and select **AI: Summary** (or **AI: Answer this** / **AI: Why watch?**) or right-click the card and choose **🤖 AI: Summary (&X)** (or its intent-specific label with the `(&X)` keyboard mnemonic).
3. An in-page toast confirms the video was queued (or alerts you if it is already queued/ready), and the toolbar icon badge displays the pending/active count. Videos are processed sequentially (1 at a time) in FIFO order.
4. Click the extension toolbar icon to open the **Side Panel** directly (typography scales with the active tab's zoom via `rem` + `useTabZoom`). Track live stages (`Queued` → `Fetching captions…` → `Analyzing…` → `Ready` / `Failed`) in the accordion list, and click any completed or failed card to expand it inline with the summary, per-video fallback notice (if any), read-only timeline, **Add to queue** / **Open on YouTube ↗** actions, `Escape` collapse, and a 3-button bottom footer (**Collapse**, **Queue**, and an icon-only **Remove** button). Removing an expanded card in single-expand mode automatically opens the next ready summary by default.
5. Click the **⚙️** icon in the Side Panel header to open the Options page (`useBuiltInAI`, `maxSavedSummaries` session retention cap defaulting to `100` in range `1–500`, `allowMultiExpand`, and `autoExpandNextOnDelete`).
6. Queue state lives in `chrome.storage.session`: it clears on browser restart, via the Side Panel **Clear** button, or when reloading a non-`/watch` YouTube feed page (opening or reloading a `/watch` tab does not wipe the session).

## Optional: browser built-in AI

Open the extension's **Options** page (via the **⚙️** button in the Side Panel header) and enable **Enhance Direct Answer with Browser Built-in AI**. This preference is off by default. The browser may need an eligible device, sufficient disk space, an unmetered connection, appropriate experimental features, and a downloaded model. Availability varies by browser version, profile, settings, and execution context.

**Important:** The extension currently returns its extractive fallback when the model is `downloadable` or `downloading`; it does not start that download itself. The availability status on the options page is checked in that page, not in the offscreen analysis context, and does not prove an analysis used the model.

### Chrome

1. **Enable Prompt API (if needed):** Open `chrome://flags/#prompt-api` (copyable from the Options page). Current Chrome may not require a flag; if needed, enable it and restart Chrome. Flag names and availability vary by version.
2. **Download the on-device model:** Open `chrome://on-device-internals`, switch to the **Broker State** tab, check **`prompt_api`** under **Use Cases**, and wait for the model asset (e.g., `nano_v3_gpu_component`) to reach **100% (`Ready`)**. Requires a capable GPU/device and ~20 GiB free disk space.
3. **Verify & enable:** Return to the extension's Options page, click **Refresh status**, confirm **Enhance Direct Answer with Browser Built-in AI** is checked, and retry an analysis.
4. For version and hardware details, see the [Official Chrome Prompt API documentation](https://developer.chrome.com/docs/ai/prompt-api).

### Edge

1. **Enable Prompt API:** Open `edge://flags/#edge-prompt-api` (copyable from the Options page). If available, set **Prompt API** to **Enabled** and restart Edge. Flag names and availability vary by version.
2. **Download the on-device model:** Open `edge://on-device-internals`, switch to the **Broker State** tab, check **`prompt_api`** under **Use Cases**, and wait for **`edge_base_model`** to reach **100% (`Ready`)**. Requires a capable device and ~20 GiB free disk space.
3. **Verify & enable:** Return to the extension's Options page, click **Refresh status**, confirm **Enhance Direct Answer with Browser Built-in AI** is checked, and retry an analysis.
4. For version and hardware details, see the [Official Microsoft Edge Prompt API documentation](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api).

The model is browser-managed; its exact identity and capabilities vary by browser and version. A model download is a network operation, not evidence that inference uses a remote AI service. The project intends inference to stay on-device, but a complete network audit is still pending.

## Current limitations

- The browser model receives only the first 2,200 characters of the joined transcript. It may miss conclusions later in the video.
- If browser AI is disabled, not ready, or fails, the extension falls back to selected captions/chapters and surfaces a per-video fallback badge and reason banner in the Side Panel; extractive fallback quality and missing captions can still limit results.
- Chapter lists and moments are heuristic, may be truncated, and do not prove a creator recommended an item. The extension does not analyze video frames or uncaptioned audio.
- English/Korean labels and prompts exist, but model/language support and summary quality are not established across browsers and videos. Verify important claims against the video.
- See [requirements](docs/specs/video-type-aware-insights/requirements.md), [design](docs/specs/video-type-aware-insights/design.md), and [tasks](docs/specs/video-type-aware-insights/tasks.md) for the proposed improvements and remaining quality gates.

## System Overview

The extension is built with WXT (Manifest V3) and split into browser entrypoints (`entrypoints/`) and reusable domain/UI/pipeline modules (`src/`):

1. **YouTube Content Scripts (`entrypoints/youtube.content.ts`, `entrypoints/youtube-queue-bridge.content.ts`, `src/content/`)** track hovered/right-clicked video cards, inject the 3-dot menu item, send `ENQUEUE_VIDEO` to Background, prefetch same-origin transcripts (`FETCH_YOUTUBE_TRANSCRIPT` via YouTube's `get_panel` endpoint), bridge Side Panel Watch Queue (`ADD_TO_YOUTUBE_QUEUE`) and Polymer dropdown-close commands to MAIN world, render Shadow-DOM queue/duplicate toasts, and send `RESET_SESSION_QUEUE` on non-`/watch` feed reloads.
2. **Background Service Worker (`entrypoints/background.ts`)** configures `openPanelOnActionClick: true`, manages the `🤖` YouTube context menu, acts as the sole serialized writer (`writeChain`) to `chrome.storage.session` (`ytAiSessionQueue`), prefetches transcripts from open YouTube tabs before invoking the offscreen worker, runs the 1-at-a-time FIFO queue against the offscreen document with a watchdog timeout, reconciles orphaned jobs on startup, updates the toolbar badge (text and colors), and trims terminal jobs when `maxSavedSummaries` changes.
3. **Offscreen Analysis Pipeline (`entrypoints/offscreen/`, `src/offscreen/`)** runs on-device analysis using YouTube captions/chapters, Desert Ant (`@desert-ant-labs/gist`, `@desert-ant-labs/voz`, and extractive scoring), optional browser Built-in Prompt API (`LanguageModel` / `ai.languageModel`), and `open-jev` verdicts (without numeric bait scores), emitting `ANALYSIS_PROGRESS` stage ticks and per-video `FallbackInfo`.
4. **Side Panel & Options UI (`entrypoints/sidepanel/`, `src/sidepanel/`, `entrypoints/options/`, `src/options/`)** renders the read-only Accordion Queue Side Panel (`SidePanelApp`) with expanded footer controls (`Collapse`, `Queue`, icon-only delete) and post-delete auto-expand, plus the `⚙️` Options page (`SettingsPanel`) for `useBuiltInAI`, `maxSavedSummaries`, `allowMultiExpand`, and `autoExpandNextOnDelete`.

## Local Interface & Invariants

- `[wxt.config.ts:default]` — WXT configuration (`defineConfig`) enabling `@wxt-dev/module-react`, registering a `build:publicAssets` hook that bundles local ONNX Runtime Web assets (`ort/ort-wasm-simd-threaded.asyncify.{mjs,wasm}`), and declaring MV3 manifest `name: "Local AI Summaries for YouTube"`, `icons` (`icon/{16,32,48,128}.png`), permissions (`contextMenus`, `storage`, `offscreen`, `sidePanel`, `declarativeNetRequestWithHostAccess`), `action: { default_title: "Local AI Summaries for YouTube", default_icon: ... }`, host permissions (`*://*.youtube.com/*`), and extension page CSP (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`).

## Subdirectories & System Boundaries

- Entrypoints: [./entrypoints/README.md](./entrypoints/README.md) — WXT background service worker, isolated-world YouTube content script, and child HTML/UI entrypoints for offscreen, sidepanel, and options contexts.
- Source: [./src/README.md](./src/README.md) — Core extension modules covering YouTube DOM/menu/toast (`./src/content/README.md`), Side Panel UI (`./src/sidepanel/README.md`), on-device offscreen analysis (`./src/offscreen/README.md`), options UI (`./src/options/README.md`), and shared types/classifier/storage/queue-store/URL helpers (`./src/shared/README.md`).

## Global Invariants

- **On-device inference boundary**: Analysis runs locally inside the offscreen document using local models and the optional browser Prompt API; no external AI inference API is called (`[src/offscreen/pipeline.ts:analyzeVideoPipeline]`, `[src/offscreen/builtin-ai.ts:synthesizeWithBuiltInAI]`).
- **Opt-in Built-in AI default**: `DEFAULT_SETTINGS.useBuiltInAI` is `false` and `analyzeVideoPipeline` gates `synthesizeWithBuiltInAI` behind `settings.useBuiltInAI && fullText.length > 0` (`[src/shared/storage.ts:DEFAULT_SETTINGS]`, `[src/offscreen/pipeline.ts:analyzeVideoPipeline]`).
- **Cross-context message contract**: All runtime messages between content script, Side Panel, background service worker, and offscreen worker conform to `ExtensionMessage` (`[src/shared/types.ts:ExtensionMessage]`).
- **Single-writer session queue & single offscreen worker**: `entrypoints/background.ts` is the sole writer to `chrome.storage.session` (`ytAiSessionQueue`) via `writeChain`, enforces 1-at-a-time offscreen execution (`isOffscreenRunning`), and reuses any existing `OFFSCREEN_DOCUMENT` context (`[entrypoints/background.ts:ensureOffscreenDocument]`).

## Global Side Effects

- **Chrome extension APIs**: Configures `chrome.sidePanel.setPanelBehavior`, installs a dynamic `declarativeNetRequest` rule stripping `Origin`/`Referer` on YouTube Innertube `/youtubei/v1/player` requests (`ensureYouTubeInnertubeHeaderRule`), registers the `🤖` (`&X`) context menu, creates/closes an offscreen document (`offscreen.html`), updates `chrome.action.setBadgeText`, exchanges `chrome.runtime` / `chrome.tabs` messages (including `GET_VIDEO_METADATA` lookups between background and the YouTube content script), attaches `chrome.tabs` zoom/activation listeners in the Side Panel (`useTabZoom`), persists `ytAiExtensionSettings` in `chrome.storage.sync`, and persists `ytAiSessionQueue` in `chrome.storage.session`.
- **YouTube DOM**: Attaches capture-phase listeners and a `MutationObserver` on `*://*.youtube.com/*`, injects `#yt-ai-insight-menu-item`, and mounts a Shadow-DOM toast overlay.
- **Network & local ML runtimes**: Fetches YouTube Innertube player data, watch HTML, and `fmt=json3` caption tracks from the offscreen worker; lazily loads on-device WASM/WebGPU singletons (`@desert-ant-labs/gist`, `@desert-ant-labs/voz`, `open-jev`) and optional browser `LanguageModel` sessions.

## System Verification

```sh
bun run test
bun run typecheck
bun run build
bun run build:edge
```

---

*Independent extension. Not affiliated with, endorsed by, or sponsored by Google LLC or YouTube. YouTube is a trademark of Google LLC.*
