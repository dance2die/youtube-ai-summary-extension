# YouTube AI Insight

A Chrome/Edge extension prototype that queues YouTube video cards and displays on-device summaries, verdicts, and key moments in a **Side Panel** (Master/Detail feed). It uses YouTube captions and description chapters, local extractive analysis, `open-jev` verdicts, and an optional browser-provided on-device language model.

> **Prototype:** Outputs can be incomplete or wrong. Browser AI is optional and off by default. Whenever Browser Built-in AI is disabled/unavailable, captions are missing, or `open-jev` falls back, the Side Panel displays an explicit per-video fallback badge and reason banner. Verdicts are experimental heuristics, **not fact-checks** (numeric bait scores have been removed). Planned type-aware output templates are not implemented yet; see the [specification](docs/specs/video-type-aware-insights/requirements.md) and [Side Panel design](docs/designs/side-panel-queue.md).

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
4. Click the extension toolbar icon to open the **Side Panel** directly (typography scales with the active tab's zoom via `rem` + `useTabZoom`). Track live stages (`Queued` → `Fetching captions…` → `Analyzing…` → `Ready` / `Failed`) in the Master list, and click any completed card to open the Detail view with the summary, per-video fallback notice (if any), read-only timeline, plain **Open on YouTube ↗** link, floating bottom-left **← Back** button, and `Alt+ArrowLeft` back shortcut.
5. Click the **⚙️** icon in the Side Panel header to open the Options page (`useBuiltInAI` toggle and `maxSavedSummaries` session retention cap, default `100`, range `1–500`).
6. Queue state lives in `chrome.storage.session`: it clears on browser restart, via the Side Panel **Clear** button, or when reloading a non-`/watch` YouTube feed page (opening or reloading a `/watch` tab does not wipe the session).

## Optional: browser built-in AI

Open the extension's **Options** page (via the **⚙️** button in the Side Panel header) and enable **Enhance Direct Answer with Browser Built-in AI**. This preference is off by default. The browser may need an eligible device, sufficient disk space, an unmetered connection, appropriate experimental features, and a downloaded model. Availability varies by browser version, profile, settings, and execution context.

**Important:** The extension currently returns its extractive fallback when the model is `downloadable` or `downloading`; it does not start that download itself. The availability status on the options page is checked in that page, not in the offscreen analysis context, and does not prove an analysis used the model.

### Chrome

1. Consult the current [Chrome Prompt API documentation](https://developer.chrome.com/docs/ai/prompt-api) for supported versions, device requirements, and model download instructions. Update Chrome if needed.
2. Enable the extension's browser-AI setting. Current Chrome may not require flags for the Prompt API; `chrome://flags/#prompt-api` is offered in some versions. Follow the current Chrome documentation and restart after changing any flag. Flag names and availability can change.
3. Check `chrome://on-device-internals` for model status, if available. Chrome's [Prompt API playground](https://chrome.dev/web-ai-demos/prompt-api-playground/) can help test or initiate the browser-managed model download; follow its instructions and use only non-sensitive test text. Model download and use may require user interaction.
4. Once the model is ready, try an analysis again. Chrome synthesis in the user's regular profile has not been independently verified for this project.

### Edge

1. Consult [Microsoft's Prompt API documentation](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api) for supported versions, device requirements, and the current **Prompt API** flag. For local testing on Edge 158 or later, enable it if offered and restart Edge. One user reported using `edge://flags/#edge-prompt-api`; flag names and availability may differ by version.
2. Enable the extension's browser-AI setting.
3. If a model is not ready, inspect `edge://on-device-internals/`. In one Edge Stable 157 profile, the **Broker State → Use Cases** controls were present; the user requested use cases there, the `edge_base_model` downloaded, and `prompt_api` showed **Available**. A summary subsequently worked. The exact flags that made those controls appear and the earlier failure state are unknown; this is a troubleshooting observation, not a guaranteed setup procedure. If a `prompt_api` request control is available, try that specific control and wait for the asset to show **Ready**.
4. Retry the analysis. In one Edge 158 profile, the user reported that offscreen availability changed from API missing to `available` after enabling the Prompt API flag. This confirms availability in that context, not successful generation or summary quality. If the controls or model are unavailable, follow Microsoft's current documentation; do not assume all use cases or experimental flags must be enabled.

The model is browser-managed; its exact identity and capabilities vary by browser and version. A model download is a network operation, not evidence that inference uses a remote AI service. The project intends inference to stay on-device, but a complete network audit is still pending.

## Current limitations

- The browser model receives only the first 2,200 characters of the joined transcript. It may miss conclusions later in the video.
- If browser AI is disabled, not ready, or fails, the extension falls back to selected captions/chapters and surfaces a per-video fallback badge and reason banner in the Side Panel; extractive fallback quality and missing captions can still limit results.
- Chapter lists and moments are heuristic, may be truncated, and do not prove a creator recommended an item. The extension does not analyze video frames or uncaptioned audio.
- English/Korean labels and prompts exist, but model/language support and summary quality are not established across browsers and videos. Verify important claims against the video.
- See [requirements](docs/specs/video-type-aware-insights/requirements.md), [design](docs/specs/video-type-aware-insights/design.md), and [tasks](docs/specs/video-type-aware-insights/tasks.md) for the proposed improvements and remaining quality gates.

## System Overview

The extension is built with WXT (Manifest V3) and split into browser entrypoints (`entrypoints/`) and reusable domain/UI/pipeline modules (`src/`):

1. **YouTube Content Script (`entrypoints/youtube.content.ts`, `src/content/`)** tracks hovered/right-clicked video cards, injects the 3-dot menu item, sends `ENQUEUE_VIDEO` to Background, renders Shadow-DOM queue/duplicate toasts, and sends `RESET_SESSION_QUEUE` on non-`/watch` feed reloads.
2. **Background Service Worker (`entrypoints/background.ts`)** configures `openPanelOnActionClick: true`, manages the `🤖` YouTube context menu, acts as the sole serialized writer (`writeChain`) to `chrome.storage.session` (`ytAiSessionQueue`), runs the 1-at-a-time FIFO queue against the offscreen document with a watchdog timeout, reconciles orphaned jobs on startup, updates the toolbar badge, and trims terminal jobs when `maxSavedSummaries` changes.
3. **Offscreen Analysis Pipeline (`entrypoints/offscreen/`, `src/offscreen/`)** runs on-device analysis using YouTube captions/chapters, Desert Ant (`@desert-ant-labs/gist`, `@desert-ant-labs/voz`, and extractive scoring), optional browser Built-in Prompt API (`LanguageModel` / `ai.languageModel`), and `open-jev` verdicts (without numeric bait scores), emitting `ANALYSIS_PROGRESS` stage ticks and per-video `FallbackInfo`.
4. **Side Panel & Options UI (`entrypoints/sidepanel/`, `src/sidepanel/`, `entrypoints/options/`, `src/options/`)** renders the read-only Master/Detail Side Panel (`SidePanelApp`) and the `⚙️` Options page (`SettingsPanel`) for `useBuiltInAI` and `maxSavedSummaries`.

## Local Interface & Invariants

- `[wxt.config.ts:default]` — WXT configuration (`defineConfig`) enabling `@wxt-dev/module-react`, registering a `build:publicAssets` hook that bundles local ONNX Runtime Web assets (`ort/ort-wasm-simd-threaded.asyncify.{mjs,wasm}`), and declaring MV3 manifest permissions (`contextMenus`, `storage`, `offscreen`, `sidePanel`, `declarativeNetRequestWithHostAccess`), `action: { default_title: "YouTube AI Summaries" }`, host permissions (`*://*.youtube.com/*`), and extension page CSP (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`).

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
