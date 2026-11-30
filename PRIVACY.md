# Privacy Policy — Local AI Summaries for YouTube

**Effective Date:** November 29, 2026

**Local AI Summaries for YouTube** is designed to be privacy-first and on-device. We do not collect, store, transmit, sell, or share any of your personal data to developer-operated servers or third-party analytics services.

## 1. Data Collection

We do **not** collect any personal information, browsing history, analytics, telemetry, or usage data. There are no external analytics scripts, tracking pixels, or developer-operated backend servers.

## 2. On-Device Processing & YouTube Page Integration

All video analysis and summarization happen locally in your browser:

- **YouTube content:** When you queue a video, the extension reads the video's title, URL, thumbnail, description chapters, and captions/transcript directly from YouTube solely to generate a summary, key moments, and verdict in the Side Panel.
- **YouTube Watch Queue action:** When you click **Add to queue** in the Side Panel, the extension interacts with the active YouTube tab's page context to trigger YouTube's native "Add to queue" action for that video.
- **Local AI inference:** Default summarization runs locally in your browser via WebAssembly/ONNX (`Desert Ant` + `open-jev`). If you enable the optional **Browser Built-in AI** setting, the extension uses your browser's own on-device Prompt API (Chrome/Edge). No transcripts, prompts, or summaries are sent to external AI APIs.

## 3. Browser Storage

The extension uses Chrome's built-in storage APIs as follows:

- **Session queue (`chrome.storage.session`):** Your current session's video queue and generated summaries (up to your configured limit, default 100 items, max 500) are stored in ephemeral in-memory session storage on your device. This data is automatically cleared when your browser session ends, or immediately when you click **Clear** in the Side Panel.
- **Preferences (`chrome.storage.sync`):** Your extension settings (the session summary cap and the optional Browser Built-in AI toggle) are stored in `chrome.storage.sync`. If you have Chrome or Edge Sync enabled, your browser may sync these two preferences across your signed-in browser profiles via Google or Microsoft Sync; no video titles, URLs, or transcripts are stored in `chrome.storage.sync`.

Uninstalling the extension removes its stored data.

## 4. Network Requests

The extension only makes network requests necessary to perform its core function:

- **YouTube (`youtube.com`, `i.ytimg.com`):** Fetches video metadata, caption tracks/transcripts, and thumbnails for videos you explicitly add to the queue. When fetching transcripts from YouTube, the extension may include your existing browser session cookies (`credentials: "include"`) and, on open `youtube.com` tabs, read YouTube's `SAPISID` cookie to compute a standard `SAPISIDHASH` header for YouTube's own `/youtubei/v1/get_panel` and `/youtubei/v1/get_transcript` endpoints. These credentials are sent strictly to `youtube.com` and are never logged, stored by the extension, or sent to any other domain.
- **On-device ML weights:** ONNX Runtime Web WASM runtime files are bundled locally inside the extension. On first use, the local ML libraries (`open-jev` via `@huggingface/transformers`, `@desert-ant-labs/gist`, and `@desert-ant-labs/voz`) may download static open-source model weights to cache them locally in your browser. No user data, video titles, or transcripts are sent in these requests.

## 5. Permissions

- **`sidePanel`**: Displays the analysis queue and summaries in the browser Side Panel.
- **`offscreen`**: Runs local WebAssembly/ONNX and optional Built-in AI inference in an offscreen document.
- **`storage`**: Stores your ephemeral session queue (`chrome.storage.session`) and preferences (`chrome.storage.sync`).
- **`contextMenus`**: Adds a right-click menu item on YouTube links/pages to queue videos.
- **`declarativeNetRequestWithHostAccess`**: Registers a single dynamic rule scoped strictly to this extension's own initiator domain targeting `||youtube.com/youtubei/v1/` to strip `Origin` and `Referer` headers from extension-initiated transcript/player fetches so YouTube does not reject offscreen requests with HTTP 403. It never modifies requests from web pages or other extensions.
- **Host permission (`*://*.youtube.com/*`)**: Allows the extension to integrate with YouTube pages (context menu, Watch Queue action) and fetch captions/transcripts for queued videos.

## 6. Third-Party Services

This extension interacts with YouTube pages you visit and is subject to [YouTube's Terms of Service](https://www.youtube.com/t/terms) and [Google's Privacy Policy](https://policies.google.com/privacy) regarding your use of YouTube itself. We have no affiliation with YouTube or Google.

## 7. Changes to This Policy

If this privacy policy changes in a future release, the updated version will be published in this repository with a revised effective date.

## 8. Contact

If you have questions about this privacy policy, please open an issue in the extension's GitHub repository.
