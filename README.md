# YouTube AI Insight

A Chrome/Edge extension prototype that analyzes a YouTube video card and displays a summary or selected moments in the browser's **DevTools Console**. It uses YouTube captions and description chapters, local extractive analysis, and an optional browser-provided on-device language model.

> **Prototype:** Outputs can be incomplete or wrong. Browser AI is optional and off by default. When it is unavailable or fails, the current version silently falls back to excerpts or chapters, even though the card still says “Direct Answer.” Verdicts and bait scores are experimental heuristics, **not fact-checks**. The planned type-aware output and clearer fallback states are not implemented yet; see the [specification](docs/specs/video-type-aware-insights/requirements.md).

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

1. Open YouTube and open DevTools (`F12` or `Ctrl+Shift+J` on Windows/Linux; `Cmd+Option+J` on macOS). Select the **Console** tab.
2. On a supported video card, right-click it or open its **⋮** menu. Choose the injected **AI: Summary**, **AI: Answer this**, or **AI: Why watch?** entry. The label is inferred from the title and whether the item is a Short.
3. Wait for analysis; the result appears in the Console, not as a YouTube page overlay. First use may take longer while local models initialize. If no item appears, try a video in the home/search feed and refresh the tab; YouTube's markup can change.
4. To operate on the latest result, enter these commands in the DevTools Console with the YouTube page selected as the execution context:

   - `ytai.open()` — open the video in a new tab.
   - `ytai.queue()` — try to add the selected card to YouTube's queue; availability depends on YouTube's UI.
   - `ytai.jump(1)` — open the first listed moment; use another one-based index for a different moment. An unavailable index opens the video without a timestamp.
   - `ytai.copy()` — copy the text result when clipboard access is available.

The old single-key shortcuts are removed: the console card does not capture page-wide keyboard input. The console may need scrolling, especially when docked narrowly.

## Optional: browser built-in AI

Open the extension's popup or options page and enable **Enhance Direct Answer with Browser Built-in AI**. This preference is off by default. The browser may need an eligible device, sufficient disk space, an unmetered connection, appropriate experimental features, and a downloaded model. Availability varies by browser version, profile, settings, and execution context.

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
- If browser AI is disabled, not ready, or fails, selected captions/chapters are used without a clear mode or failure reason. Missing captions can also limit results.
- Chapter lists and moments are heuristic, may be truncated, and do not prove a creator recommended an item. The extension does not analyze video frames or uncaptioned audio.
- English/Korean labels and prompts exist, but model/language support and summary quality are not established across browsers and videos. Verify important claims against the video.
- See [requirements](docs/specs/video-type-aware-insights/requirements.md), [design](docs/specs/video-type-aware-insights/design.md), and [tasks](docs/specs/video-type-aware-insights/tasks.md) for the proposed improvements and remaining quality gates.

## Development checks

```sh
bun run test
bun run typecheck
bun run build
bun run build:edge
```
