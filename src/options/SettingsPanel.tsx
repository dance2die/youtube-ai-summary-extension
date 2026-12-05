import { useEffect, useState } from "react";
import {
  checkBuiltInAIAvailability,
  type BuiltInAIStatus,
} from "../offscreen/builtin-ai";
import {
  DEFAULT_SETTINGS,
  MAX_SAVED_SUMMARIES_LIMIT,
  MIN_SAVED_SUMMARIES_LIMIT,
  clampMaxSavedSummaries,
  getSettings,
  saveSettings,
} from "../shared/storage";

type BrowserTab = "chrome" | "edge";

interface BrowserGuideConfig {
  id: BrowserTab;
  label: string;
  flagUrl: string;
  flagNote: string;
  internalsUrl: string;
  modelAssetName: string;
  requirementHint: string;
  docsLabel: string;
  docsUrl: string;
}

const BROWSER_GUIDES: Record<BrowserTab, BrowserGuideConfig> = {
  chrome: {
    id: "chrome",
    label: "Google Chrome",
    flagUrl: "chrome://flags/#prompt-api",
    flagNote:
      "Chrome may not require a flag. If needed, enable it and restart Chrome. Names and availability vary by version.",
    internalsUrl: "chrome://on-device-internals",
    modelAssetName: "nano_v3_gpu_component",
    requirementHint:
      "Requires a capable GPU/device and ~20 GiB free disk space.",
    docsLabel: "Official Chrome Docs ↗",
    docsUrl: "https://developer.chrome.com/docs/ai/prompt-api",
  },
  edge: {
    id: "edge",
    label: "Microsoft Edge",
    flagUrl: "edge://flags/#edge-prompt-api",
    flagNote:
      "If available, set Prompt API to Enabled and restart Edge. Names and availability vary by version.",
    internalsUrl: "edge://on-device-internals",
    modelAssetName: "edge_base_model",
    requirementHint:
      "Requires a capable device and ~20 GiB free disk space.",
    docsLabel: "Official Edge Docs ↗",
    docsUrl:
      "https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api",
  },
};

function detectDefaultBrowserTab(): BrowserTab {
  if (
    typeof navigator !== "undefined" &&
    /\bEdg\//.test(navigator.userAgent ?? "")
  ) {
    return "edge";
  }
  return "chrome";
}

export function SettingsPanel() {
  const [useBuiltInAI, setUseBuiltInAI] = useState(DEFAULT_SETTINGS.useBuiltInAI);
  const [maxSavedSummaries, setMaxSavedSummaries] = useState(
    DEFAULT_SETTINGS.maxSavedSummaries,
  );
  const [allowMultiExpand, setAllowMultiExpand] = useState(
    DEFAULT_SETTINGS.allowMultiExpand,
  );
  const [autoExpandNextOnDelete, setAutoExpandNextOnDelete] = useState(
    DEFAULT_SETTINGS.autoExpandNextOnDelete,
  );
  const [aiStatus, setAiStatus] = useState<BuiltInAIStatus | "checking">("checking");
  const [activeBrowser, setActiveBrowser] = useState<BrowserTab>(detectDefaultBrowserTab);
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  async function refreshAIStatus() {
    setAiStatus("checking");
    const status = await checkBuiltInAIAvailability();
    setAiStatus(status);
  }

  useEffect(() => {
    void getSettings().then((s) => {
      setUseBuiltInAI(s.useBuiltInAI);
      setMaxSavedSummaries(s.maxSavedSummaries);
      setAllowMultiExpand(s.allowMultiExpand);
      setAutoExpandNextOnDelete(s.autoExpandNextOnDelete);
    });
    void checkBuiltInAIAvailability().then(setAiStatus);
  }, []);

  function flashSavedToast() {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1500);
  }

  async function handleToggle(checked: boolean) {
    setUseBuiltInAI(checked);
    await saveSettings({ useBuiltInAI: checked });
    flashSavedToast();
  }

  async function handleMultiExpandToggle(checked: boolean) {
    setAllowMultiExpand(checked);
    await saveSettings({ allowMultiExpand: checked });
    flashSavedToast();
  }

  async function handleAutoExpandNextToggle(checked: boolean) {
    setAutoExpandNextOnDelete(checked);
    await saveSettings({ autoExpandNextOnDelete: checked });
    flashSavedToast();
  }

  async function handleMaxSavedSummariesChange(rawValue: string) {
    const parsed = Number(rawValue);
    const clamped = clampMaxSavedSummaries(parsed);
    setMaxSavedSummaries(clamped);
    await saveSettings({ maxSavedSummaries: clamped });
    flashSavedToast();
  }

  async function copyFlag(flagUrl: string) {
    await navigator.clipboard.writeText(flagUrl);
    setCopiedFlag(flagUrl);
    setTimeout(() => setCopiedFlag(null), 1800);
  }

  const statusBadge =
    aiStatus === "available"
      ? { text: "🟢 Available in settings page", bg: "#123823", fg: "#6DD58C" }
      : aiStatus === "downloadable"
        ? { text: "🟡 Model download required", bg: "#3B2E00", fg: "#FDE293" }
        : aiStatus === "downloading"
          ? { text: "🟡 Model download in progress", bg: "#3B2E00", fg: "#FDE293" }
          : aiStatus === "checking"
            ? { text: "Checking model availability...", bg: "#282A2E", fg: "#C4C7C5" }
            : { text: "🔴 Unavailable in settings page", bg: "#3D1B1A", fg: "#F2B8B5" };

  return (
    <div
      style={{
        fontFamily: "'Google Sans', 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#131314",
        color: "#E3E3E3",
        width: "100%",
        maxWidth: 620,
        boxSizing: "border-box",
        padding: 20,
        margin: "0 auto",
      }}
    >
      <style>{`
        .ytai-opt-copy-btn {
          transition: background-color 140ms ease, filter 140ms ease;
        }
        .ytai-opt-copy-btn:hover {
          background-color: #0B57D0 !important;
        }
        .ytai-opt-copy-btn:focus-visible {
          outline: 2px solid #A8C7FA;
          outline-offset: 2px;
        }
        .ytai-opt-link {
          text-decoration: none;
          transition: color 140ms ease;
        }
        .ytai-opt-link:hover {
          color: #D3E3FD !important;
          text-decoration: underline;
        }
        .ytai-opt-link:focus-visible {
          outline: 2px solid #A8C7FA;
          outline-offset: 2px;
          border-radius: 4px;
        }
        .ytai-opt-secondary-btn {
          transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
        }
        .ytai-opt-secondary-btn:hover:not(:disabled) {
          background-color: #35383D !important;
          border-color: #6B6F76 !important;
        }
        .ytai-opt-secondary-btn:focus-visible {
          outline: 2px solid #A8C7FA;
          outline-offset: 2px;
        }
        @media (prefers-reduced-motion: reduce) {
          .ytai-opt-copy-btn,
          .ytai-opt-link,
          .ytai-opt-secondary-btn {
            transition: none;
          }
        }
      `}</style>
      <div
        style={{
          backgroundColor: "#1E1F22",
          border: "1px solid #444746",
          borderRadius: 16,
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img
              src="/icon/32.png"
              width={22}
              height={22}
              alt=""
              aria-hidden="true"
              style={{ display: "block", flexShrink: 0, borderRadius: 5 }}
            />
            <div>
              <h2 style={{ margin: 0, fontSize: 18, color: "#E3E3E3", lineHeight: 1.25 }}>
                Local AI Summaries for YouTube
              </h2>
              <div style={{ fontSize: 12, color: "#9AA0A6", marginTop: 2 }}>
                Settings
              </div>
            </div>
          </div>
          {savedToast && (
            <span style={{ fontSize: 12, color: "#6DD58C", flexShrink: 0 }}>✓ Saved</span>
          )}
        </div>

        <p style={{ margin: "8px 0 16px", fontSize: 13, color: "#C4C7C5" }}>
          Default engine runs 100% locally via <strong>Desert Ant</strong> +{" "}
          <strong>open-jev</strong> (Extractive Mode, zero setup).
        </p>

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: 12,
            backgroundColor: "#282A2E",
            borderRadius: 12,
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={useBuiltInAI}
            onChange={(e) => void handleToggle(e.target.checked)}
            style={{ marginTop: 3, accentColor: "#A8C7FA", width: 16, height: 16 }}
          />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              Enhance Direct Answer with Browser Built-in AI
            </div>
            <div style={{ fontSize: 12, color: "#C4C7C5", marginTop: 4 }}>
              Uses the browser's on-device Prompt API to synthesize 1–2 sentences from the start of the transcript.
            </div>
          </div>
        </label>

        <div
          style={{
            marginTop: 12,
            padding: 12,
            backgroundColor: "#282A2E",
            borderRadius: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <label
              htmlFor="max-saved-summaries-input"
              style={{ fontSize: 14, fontWeight: 600, display: "block" }}
            >
              Max saved summaries per session
            </label>
            <div style={{ fontSize: 12, color: "#C4C7C5", marginTop: 4 }}>
              Retains up to {MAX_SAVED_SUMMARIES_LIMIT} completed or failed items in the Side Panel ({MIN_SAVED_SUMMARIES_LIMIT}–{MAX_SAVED_SUMMARIES_LIMIT}, default {DEFAULT_SETTINGS.maxSavedSummaries}). Oldest items are evicted first.
            </div>
          </div>
          <input
            id="max-saved-summaries-input"
            type="number"
            min={MIN_SAVED_SUMMARIES_LIMIT}
            max={MAX_SAVED_SUMMARIES_LIMIT}
            value={maxSavedSummaries}
            onChange={(e) => void handleMaxSavedSummariesChange(e.target.value)}
            style={{
              width: 76,
              padding: "6px 8px",
              borderRadius: 8,
              border: "1px solid #444746",
              backgroundColor: "#1E1F22",
              color: "#E3E3E3",
              fontSize: 14,
              textAlign: "right",
              flexShrink: 0,
            }}
          />
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            marginTop: 12,
            padding: 12,
            backgroundColor: "#282A2E",
            borderRadius: 12,
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            data-testid="allow-multi-expand-checkbox"
            checked={allowMultiExpand}
            onChange={(e) => void handleMultiExpandToggle(e.target.checked)}
            style={{ marginTop: 3, accentColor: "#A8C7FA", width: 16, height: 16 }}
          />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              Allow expanding multiple summaries at once
            </div>
            <div style={{ fontSize: 12, color: "#C4C7C5", marginTop: 4 }}>
              Keep multiple cards open in the Side Panel instead of collapsing the previous one.
            </div>
          </div>
        </label>

        <label
          data-testid="auto-expand-next-card"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            marginTop: 12,
            padding: 12,
            backgroundColor: "#282A2E",
            borderRadius: 12,
            cursor: "pointer",
            opacity: allowMultiExpand ? 0.72 : 1,
          }}
        >
          <input
            type="checkbox"
            data-testid="auto-expand-next-checkbox"
            checked={autoExpandNextOnDelete}
            aria-describedby={
              allowMultiExpand ? "auto-expand-next-paused-note" : undefined
            }
            onChange={(e) => void handleAutoExpandNextToggle(e.target.checked)}
            style={{ marginTop: 3, accentColor: "#A8C7FA", width: 16, height: 16 }}
          />
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              Auto-expand next summary after removing
            </div>
            <div style={{ fontSize: 12, color: "#C4C7C5", marginTop: 4 }}>
              Automatically open the next ready summary after removing an expanded card. Skipped when 'Allow expanding multiple summaries at once' is enabled.
            </div>
            {allowMultiExpand && (
              <div
                id="auto-expand-next-paused-note"
                data-testid="auto-expand-next-paused-note"
                style={{ fontSize: 12, color: "#FDE293", marginTop: 6 }}
              >
                Paused while multiple expanded summaries are enabled
              </div>
            )}
          </div>
        </label>

        <div
          style={{
            marginTop: 16,
            padding: 14,
            backgroundColor: "#282A2E",
            borderRadius: 12,
            border: "1px solid #444746",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
            How to Enable Built-in AI in Your Browser
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 500,
                backgroundColor: statusBadge.bg,
                color: statusBadge.fg,
              }}
            >
              {statusBadge.text}
            </div>

            <button
              type="button"
              className="ytai-opt-secondary-btn"
              data-testid="refresh-ai-status"
              disabled={aiStatus === "checking"}
              onClick={() => void refreshAIStatus()}
              style={{
                background: "#1E1F22",
                color: "#E3E3E3",
                border: "1px solid #444746",
                borderRadius: 8,
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 600,
                cursor: aiStatus === "checking" ? "default" : "pointer",
                opacity: aiStatus === "checking" ? 0.6 : 1,
              }}
            >
              {aiStatus === "checking" ? "Checking…" : "Refresh status"}
            </button>
          </div>

          <div style={{ fontSize: 12, color: "#C4C7C5", marginBottom: 12 }}>
            Offscreen availability may differ. This extension does not start the download when the model
            is downloadable or downloading; follow the 2 steps below to enable the API and download your
            browser's local model.
          </div>

          <div
            role="tablist"
            aria-label="Browser setup instructions"
            style={{
              display: "flex",
              gap: 6,
              marginBottom: 12,
              padding: 4,
              backgroundColor: "#1E1F22",
              borderRadius: 10,
              border: "1px solid #3C4043",
            }}
          >
            {(["chrome", "edge"] as const).map((tabId) => {
              const guide = BROWSER_GUIDES[tabId];
              const isSelected = activeBrowser === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  id={`browser-tab-${tabId}`}
                  data-testid={`browser-tab-${tabId}`}
                  aria-selected={isSelected}
                  aria-controls={`browser-panel-${tabId}`}
                  className="ytai-opt-secondary-btn"
                  onClick={() => setActiveBrowser(tabId)}
                  style={{
                    flex: 1,
                    background: isSelected ? "#2F3542" : "transparent",
                    color: isSelected ? "#D3E3FD" : "#C4C7C5",
                    border: isSelected ? "1px solid #5F8CE0" : "1px solid transparent",
                    borderRadius: 7,
                    padding: "6px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {guide.label}
                </button>
              );
            })}
          </div>

          {(["chrome", "edge"] as const).map((tabId) => {
            const guide = BROWSER_GUIDES[tabId];
            const isSelected = activeBrowser === tabId;
            return (
              <div
                key={tabId}
                role="tabpanel"
                id={`browser-panel-${tabId}`}
                data-testid={`browser-panel-${tabId}`}
                aria-labelledby={`browser-tab-${tabId}`}
                hidden={!isSelected}
                style={{ fontSize: 12, color: "#C4C7C5" }}
              >
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 600, color: "#E3E3E3", marginBottom: 4 }}>
                    Step 1 — Enable Prompt API
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      backgroundColor: "#1E1F22",
                      borderRadius: 8,
                    }}
                  >
                    <code style={{ fontSize: 11, color: "#A8C7FA", overflowWrap: "anywhere" }}>
                      {guide.flagUrl}
                    </code>
                    <button
                      type="button"
                      className="ytai-opt-copy-btn"
                      onClick={() => void copyFlag(guide.flagUrl)}
                      style={{
                        background: "#0842A0",
                        color: "#D3E3FD",
                        border: "none",
                        borderRadius: 6,
                        padding: "4px 8px",
                        fontSize: 11,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      {copiedFlag === guide.flagUrl ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  <div style={{ marginTop: 6, lineHeight: 1.45 }}>{guide.flagNote}</div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 600, color: "#E3E3E3", marginBottom: 4 }}>
                    Step 2 — Download the On-Device Model
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      backgroundColor: "#1E1F22",
                      borderRadius: 8,
                    }}
                  >
                    <code style={{ fontSize: 11, color: "#A8C7FA", overflowWrap: "anywhere" }}>
                      {guide.internalsUrl}
                    </code>
                    <button
                      type="button"
                      className="ytai-opt-copy-btn"
                      onClick={() => void copyFlag(guide.internalsUrl)}
                      style={{
                        background: "#0842A0",
                        color: "#D3E3FD",
                        border: "none",
                        borderRadius: 6,
                        padding: "4px 8px",
                        fontSize: 11,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      {copiedFlag === guide.internalsUrl ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  <ol style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.5 }}>
                    <li>
                      Paste the URL above and open the <strong style={{ color: "#E3E3E3" }}>Broker State</strong> tab.
                    </li>
                    <li>
                      Under <strong style={{ color: "#E3E3E3" }}>Use Cases</strong>, check{" "}
                      <code style={{ fontSize: 11, color: "#A8C7FA" }}>prompt_api</code> to start downloading the model.
                    </li>
                    <li>
                      Wait until{" "}
                      <code style={{ fontSize: 11, color: "#A8C7FA" }}>{guide.modelAssetName}</code>{" "}
                      reaches <strong style={{ color: "#E3E3E3" }}>100% (Ready)</strong>, then click{" "}
                      <em>Refresh status</em> above.
                    </li>
                  </ol>
                  <div style={{ marginTop: 6, fontSize: 11, color: "#9AA0A6" }}>
                    {guide.requirementHint}
                  </div>
                </div>

                <a
                  className="ytai-opt-link"
                  href={guide.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "#A8C7FA", fontWeight: 600 }}
                >
                  {guide.docsLabel}
                </a>
              </div>
            );
          })}
        </div>

        <footer
          style={{
            marginTop: 16,
            paddingTop: 12,
            borderTop: "1px solid #33363A",
            fontSize: 11,
            color: "#9AA0A6",
            lineHeight: 1.45,
          }}
        >
          Independent extension. Not affiliated with, endorsed by, or sponsored by Google LLC or YouTube. YouTube is a trademark of Google LLC.
        </footer>
      </div>
    </div>
  );
}
