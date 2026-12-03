# Options

## Overview
Provides the extension's Options page UI (opened via the Settings icon in the Side Panel header) for toggling optional Browser Built-in AI synthesis, configuring Side Panel multi-card expansion (`allowMultiExpand`) and session retention cap (`maxSavedSummaries`), inspecting on-device Prompt API availability, and copying Chrome/Edge setup flag URLs.

## Interface
- `SettingsPanel` (`[SettingsPanel.tsx:SettingsPanel]`): React component rendering the Built-in AI toggle, the `"Allow expanding multiple summaries at once"` checkbox (`allowMultiExpand`, default `false`, `data-testid="allow-multi-expand-checkbox"`), the `maxSavedSummaries` numeric input (`1–500`, default `100`), live Prompt API status badge with `"Refresh status"`, and Chrome/Edge browser tabs with a 2-step on-device model download guide (`chrome://flags/#prompt-api` / `chrome://on-device-internals`, `edge://flags/#edge-prompt-api` / `edge://on-device-internals`) and copy controls.

## Invariants
- Non-triggering status probe: `SettingsPanel` checks Prompt API status via `checkBuiltInAIAvailability()` without initiating a model download (`[SettingsPanel.tsx:SettingsPanel]`).
- Bounded retention cap: `maxSavedSummaries` input values are clamped to an integer in `1..500` via `clampMaxSavedSummaries` before persisting (`[SettingsPanel.tsx:handleMaxSavedSummariesChange]`).

## Side Effects
- Reads and persists settings via `getSettings` and `saveSettings` (`chrome.storage.sync`) and probes browser Prompt API availability via `checkBuiltInAIAvailability` (`[SettingsPanel.tsx:SettingsPanel]`, `[SettingsPanel.tsx:handleToggle]`, `[SettingsPanel.tsx:handleAllowMultiExpandToggle]`, `[SettingsPanel.tsx:handleMaxSavedSummariesChange]`).
- Writes browser flag URLs (`chrome://flags/#prompt-api`, `edge://flags/#edge-prompt-api`) to `navigator.clipboard` via `writeText` and schedules `setTimeout` UI feedback timers (`1500ms`, `1800ms`) (`[SettingsPanel.tsx:flashSavedToast]`, `[SettingsPanel.tsx:copyFlag]`).

## Verification
- Run: `bun run test`
