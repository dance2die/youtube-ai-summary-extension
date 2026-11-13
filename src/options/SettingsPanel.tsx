import { useEffect, useState } from "react";
import {
  checkBuiltInAIAvailability,
  type BuiltInAIStatus,
} from "../offscreen/builtin-ai";
import { DEFAULT_SETTINGS, getSettings, saveSettings } from "../shared/storage";

const CHROME_FLAGS = [
  "chrome://flags/#optimization-guide-on-device-model",
  "chrome://flags/#prompt-api-for-gemini-nano",
];

const EDGE_FLAGS = ["edge://flags/#edge-llm-prompt-api-for-phi-mini"];

export function SettingsPanel() {
  const [useBuiltInAI, setUseBuiltInAI] = useState(DEFAULT_SETTINGS.useBuiltInAI);
  const [aiStatus, setAiStatus] = useState<BuiltInAIStatus>("unavailable");
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    void getSettings().then((s) => setUseBuiltInAI(s.useBuiltInAI));
    void checkBuiltInAIAvailability().then(setAiStatus);
  }, []);

  async function handleToggle(checked: boolean) {
    setUseBuiltInAI(checked);
    await saveSettings({ useBuiltInAI: checked });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1500);
  }

  async function copyFlag(flagUrl: string) {
    await navigator.clipboard.writeText(flagUrl);
    setCopiedFlag(flagUrl);
    setTimeout(() => setCopiedFlag(null), 1800);
  }

  const statusBadge =
    aiStatus === "available"
      ? { text: "🟢 Ready (On-device model active)", bg: "#123823", fg: "#6DD58C" }
      : aiStatus === "downloadable" || aiStatus === "downloading"
        ? { text: `🟡 ${aiStatus === "downloading" ? "Downloading model..." : "Downloadable on first use"}`, bg: "#3B2E00", fg: "#FDE293" }
        : { text: "🔴 Flag Setup Required (Using Extractive Local Mode)", bg: "#3D1B1A", fg: "#F2B8B5" };

  return (
    <div
      style={{
        fontFamily: "'Google Sans', 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#131314",
        color: "#E3E3E3",
        minWidth: 380,
        maxWidth: 580,
        padding: 20,
        margin: "0 auto",
      }}
    >
      <div
        style={{
          backgroundColor: "#1E1F22",
          border: "1px solid #444746",
          borderRadius: 16,
          padding: 20,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18, color: "#A8C7FA" }}>
            ✦ YouTube AI Insight Settings
          </h2>
          {savedToast && (
            <span style={{ fontSize: 12, color: "#6DD58C" }}>✓ Saved</span>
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
              Uses Chrome <strong>Gemini Nano</strong> or Edge <strong>Phi-4-mini</strong>{" "}
              (Prompt API) to rewrite extracted highlights into 1–2 crisp sentences.
            </div>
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
            <strong style={{ color: "#E3E3E3" }}>Google Chrome (Gemini Nano):</strong>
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
              Set Optimization Guide to <em>Enabled BypassPrefRequirement</em> &amp; Prompt API to{" "}
              <em>Enabled</em>.{" "}
              <a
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
            <strong style={{ color: "#E3E3E3" }}>Microsoft Edge (Phi-4-mini):</strong>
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
              Set to <em>Enabled</em> and relaunch.{" "}
              <a
                href="https://learn.microsoft.com/en-us/microsoft-edge/ai/prompt-api"
                target="_blank"
                rel="noreferrer"
                style={{ color: "#A8C7FA" }}
              >
                Official Edge Docs ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
