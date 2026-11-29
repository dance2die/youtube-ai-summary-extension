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

const CHROME_FLAGS = ["chrome://flags/#prompt-api"];

const EDGE_FLAGS = ["edge://flags/#edge-prompt-api"];

export function SettingsPanel() {
  const [useBuiltInAI, setUseBuiltInAI] = useState(DEFAULT_SETTINGS.useBuiltInAI);
  const [maxSavedSummaries, setMaxSavedSummaries] = useState(
    DEFAULT_SETTINGS.maxSavedSummaries,
  );
  const [aiStatus, setAiStatus] = useState<BuiltInAIStatus | "checking">("checking");
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    void getSettings().then((s) => {
      setUseBuiltInAI(s.useBuiltInAI);
      setMaxSavedSummaries(s.maxSavedSummaries);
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
        @media (prefers-reduced-motion: reduce) {
          .ytai-opt-copy-btn,
          .ytai-opt-link {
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
              display: "inline-block",
              padding: "4px 10px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 500,
              backgroundColor: statusBadge.bg,
              color: statusBadge.fg,
              marginBottom: 12,
            }}
          >
            {statusBadge.text}
          </div>

          <div style={{ fontSize: 12, color: "#C4C7C5", marginBottom: 10 }}>
            Offscreen availability may differ. This extension does not start the download when the model
            is downloadable or downloading; check the browser's model status and setup guidance below.
          </div>

          <div style={{ fontSize: 12, color: "#C4C7C5", marginBottom: 10 }}>
            <strong style={{ color: "#E3E3E3" }}>Google Chrome:</strong>
            {CHROME_FLAGS.map((flag) => (
              <div
                key={flag}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: 6,
                  padding: "6px 8px",
                  backgroundColor: "#1E1F22",
                  borderRadius: 8,
                }}
              >
                <code style={{ fontSize: 11, color: "#A8C7FA", overflowWrap: "anywhere" }}>
                  {flag}
                </code>
                <button
                  type="button"
                  className="ytai-opt-copy-btn"
                  onClick={() => void copyFlag(flag)}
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
                  {copiedFlag === flag ? "Copied!" : "Copy"}
                </button>
              </div>
            ))}
            <div style={{ marginTop: 6 }}>
              Chrome may not require a flag. If needed, check the current documentation and restart
              after changing a flag. Names and availability vary by version.{" "}
              <a
                className="ytai-opt-link"
                href="https://developer.chrome.com/docs/ai/prompt-api"
                target="_blank"
                rel="noreferrer"
                style={{ color: "#A8C7FA" }}
              >
                Official Chrome Docs ↗
              </a>
            </div>
          </div>

          <div style={{ fontSize: 12, color: "#C4C7C5", marginTop: 12 }}>
            <strong style={{ color: "#E3E3E3" }}>Microsoft Edge:</strong>
            {EDGE_FLAGS.map((flag) => (
              <div
                key={flag}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: 6,
                  padding: "6px 8px",
                  backgroundColor: "#1E1F22",
                  borderRadius: 8,
                }}
              >
                <code style={{ fontSize: 11, color: "#A8C7FA", overflowWrap: "anywhere" }}>
                  {flag}
                </code>
                <button
                  type="button"
                  className="ytai-opt-copy-btn"
                  onClick={() => void copyFlag(flag)}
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
                  {copiedFlag === flag ? "Copied!" : "Copy"}
                </button>
              </div>
            ))}
            <div style={{ marginTop: 6 }}>
              If available, set Prompt API to <em>Enabled</em> and restart Edge. Names and availability
              vary by version.{" "}
              <a
                className="ytai-opt-link"
                href="https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api"
                target="_blank"
                rel="noreferrer"
                style={{ color: "#A8C7FA" }}
              >
                Official Edge Docs ↗
              </a>
            </div>
          </div>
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
