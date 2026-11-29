# Tasks: Video-Type-Aware Insights

**Status:** In progress. The user authorized the draft scope and execution; individual observations and remaining blockers are recorded below. Check a box only after completing the work and recording observed verification; a mock or plan is not browser/model evidence.

**Execution discipline:** Preserve the existing dirty working tree. For code tasks, add a focused failing test, observe the failure, implement the smallest change, then run it again. No commits or pushes unless explicitly requested. Tasks refer to requirement groups in `requirements.md`.

## 0. Review and feasibility gate

- [x] **0.1 Review requirements and design.** The user approved proceeding with the draft first-release scope and proposed human-review quality threshold. Preserve the existing off-by-default browser AI setting and hide verdicts and bait scores in the first release. The feasibility and quality gates remain open; approval does not establish model availability or output quality. **Requires:** R1–R8.
- [ ] **0.2 Capture the baseline.** Both specified cases are **not tested**: the existing Edge extension's loaded build was unknown and background browser input was unavailable. No baseline output was captured; a paired quality comparison remains blocked until a baseline is obtained. The user approved foreground access but subsequently chose to test manually. **Requires:** R8. **Depends on:** 0.1.
- [ ] **0.3 Run local synthesis feasibility spike.** In the actual extension offscreen context, inspect availability and run English and Korean examples with a user-enabled local model; capture output, browser/model identity where exposed, constraints, and any download/network behavior. Do not send transcript text to a remote AI API. **Requires:** R2, R7, R8. **Depends on:** 0.1. **Done when:** real output is human-reviewed against the goal; if unsuitable/unavailable, stop and consult the user before choosing another engine. Mocks cannot close this gate.

**Initial investigation:** No per-case baseline was captured. An Edge 157.0.4341.60 window showed the extension toolbar entry, but its loaded build, setting, video IDs and analysis results were not verified. Chrome was running, but the extension offscreen runtime and enabled local model were not accessible to the investigator. No English or Korean synthesis was run; model availability and quality remain unknown. The feasibility task and paired quality gate remain open pending runtime access.

**Chrome follow-up:** The current Chrome extension build succeeded, but a scratch Chrome 157.0.8103.79 profile did not register it via command-line unpacked-extension loading. That attempt did not reach the offscreen Prompt API; a later attempt is recorded below.

**Isolated offscreen probe:** Puppeteer's supported extension loading reached the actual offscreen document in headless Chrome 157.0.8103.79. The coordinator independently reran the probe: `LanguageModel` existed but `availability()` returned `unavailable`; no synthesis was attempted. This result applies only to the isolated headless profile and does not establish availability in the user's regular Chrome profile. Task 0.3 remains open.

**User-observed Chrome output:** Two screenshots from different videos show timestamped fragments joined as a “Direct Answer,” with key moments and a verdict/bait score. They corroborate the reported extractive-looking output but are not a baseline for the two specified development videos; the screenshots do not establish the stored browser-AI setting or generation mode. User reported that results appeared after an initial wait.

**User-reported Edge setting:** The user reports browser AI is enabled in Edge; the displayed result still contains timestamped snippets. The reported setting alone does not establish whether the model was available or whether generation ran, since the current pipeline silently falls back on failure.

**Edge availability risk:** [Microsoft's Prompt API documentation](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api) describes a developer preview in Edge Canary and Dev. The user's active Edge executable was Stable 157.0.4341.60; an enabled extension checkbox alone is not proof of offscreen model support.

**Isolated Edge offscreen probe:** The coordinator independently reran the packaged extension in a separate headless Edge 157.0.4341.60 profile with browser AI enabled there. Neither `LanguageModel` nor the legacy `ai.languageModel` API existed in its offscreen document, so no EN/KO synthesis was attempted. This does not establish the status of the user's regular Edge profile. No alternative engine has been selected.

**User-reported Edge success:** In the regular Edge profile, the user requested use cases in `edge://on-device-internals/` and reported that `edge_base_model` downloaded. Screenshots show that asset ready and `prompt_api` available. The user then reported that a summary worked. The prior model state and exact flags that exposed the controls were not captured; the result's mode, browser-exposed model identity, per-language quality and source fidelity were not independently verified. This observation does not close 0.3 or the paired quality gate.

**Prototype keyboard fix:** The console card no longer captures page-wide keyboard input; single-key shortcuts were removed, while the `ytai.*` console bridge remains. A focused regression test and isolated Chrome/Edge extension probes with synthetic results passed. Real YouTube menu paths and the user's reloaded extension were not reverified as part of those probes.

**Alternative under consideration:** [Gemma 4 E2B ONNX](https://huggingface.co/onnx-community/gemma-4-E2B-it-ONNX) can be run with Transformers.js and WebGPU rather than the browser Prompt API. The installed Transformers.js version exports the relevant model class, but this extension has not run the model. Runtime compatibility, model downloads and licensing, English/Korean synthesis quality, references, and Chrome/Edge behavior require a separate approved feasibility spike.

**Approved spike:** The user authorized an isolated Gemma 4 E2B feasibility experiment, including the model download, before changing the extension. Hugging Face's metadata reported the public, non-gated ONNX revision `6f21c99d7e18237f8d2ce92aadfdbfeba877f63a` with Apache-2.0 licensing; the actual revision used must be recorded by the probe. This is not approval to declare task 0.3 complete or evidence of acceptable generated output.

**WebGPU prerequisite:** The coordinator observed an NVIDIA Lovelace WebGPU adapter with `shader-f16` in the packaged extension's actual offscreen document in isolated headless Edge 157.0.4341.60 and Chrome 157.0.8103.79. This establishes an adapter is available in these test environments, not that Gemma loads or produces acceptable summaries.

**Gemma spike outcome:** The isolated probe downloaded the Gemma 4 E2B Q4F16 decoder and embedding artifacts, but did not complete model initialization: one attempt timed out while loading and another ended with `Target closed`. No generated output was obtained. The coordinator stopped the worker after it exceeded its time budget. Task 0.3 remains open; subsequent crash diagnosis is recorded below.

**Gemma initialization diagnosis:** Two crash dumps contained Chromium's Windows out-of-memory exception `0xe0000008`; the coordinator independently extracted and checked both codes. Chrome extension asset responses lack `Content-Length`. The installed Transformers.js progress reader reallocates the buffer for each chunk when the size is unknown; a synthetic 4 MiB stream caused 136,314,880 bytes of copying versus 4,194,304 bytes with a known size. A scratch-only experiment supplying the correct weight-file sizes avoided that specific inefficiency but still crashed with the same out-of-memory code before generation. The exact failed allocation and whether it was host, process, WASM or GPU memory remain unknown; no mitigation has passed. Further attempts must not be reported as successful synthesis without actual outputs.

**Language risk:** [Chrome Prompt API documentation](https://developer.chrome.com/docs/ai/prompt-api) lists English, Japanese, Spanish, German and French for declared `languages`, not Korean. Check Korean explicitly in the actual extension context; documentation is not a runtime test and does not establish what this installed build can generate. *(The options page `src/options/SettingsPanel.tsx` has since been updated with a 2-step Chrome/Edge model download guide and status refresh.)*

## 1. Fixtures and provenance

- [ ] **1.1 Create labeled cases.** Proposed: `src/offscreen/__tests__/insight-fixtures.ts` and relevant test fixtures. Use minimal permitted excerpts; record source, title, coverage, expected relevant spans, and language. Seed with the two user videos plus late/unanswered question and chaptered non-list. Set aside different holdout cases before tuning. **Requires:** R2–R6, R8. **Depends on:** 0.2.
- [ ] **1.2 Capture recommendation oracle.** Verify fetched caption timestamps for the five creator-description items at `00:45`, `02:41`, `04:28`, `09:09`, `11:01`; `00:00` is intro. Assert comparison fragrances and fictional characters are not extra items. The supplied untimed transcript alone does not prove alignment. **Requires:** R4, R6, R8. **Depends on:** 1.1.

**Fixture progress:** Synthetic development and holdout cases and references to the two supplied videos have been added. The real references record verified caption availability, language, duration and temporal overlap without storing transcript text. Integrity tests pass, but titles, semantic support and source spans remain uncaptured, and no baseline quality comparison has been run. Task 1.1 remains open.

**Source availability:** The coordinator reran a local YouTube metadata/caption probe. The reaction case has 504 timed English auto-caption segments; the recommendation case has 321 timed Korean auto-caption segments. Captions overlap the supplied item timestamps, but temporal overlap alone does not verify their semantic content or recommendation status. No third-party transcript was stored in the repository.

## 2. Evidence and format

- [ ] **2.1 Fix description chapter parsing.** Modify `src/offscreen/caption-fetcher.ts`; add tests such as `src/offscreen/__tests__/caption-fetcher.test.ts` for `MM:SS~ label`, whitespace, hours, invalid ranges, ordering, duplicates and known duration. Preserve timestamps as creator-provided hints. **Requires:** R4.6, R6. **Depends on:** 1.1.
- [ ] **2.2 Normalize evidence windows.** Add `src/offscreen/transcript-windows.ts` and `src/offscreen/__tests__/transcript-windows.test.ts`. Cover overlapping/partial segments, original IDs, chronology, timestamps and complete/partial/unknown coverage. **Requires:** R2.2, R6.1–R6.3. **Depends on:** 1.1.
- [ ] **2.3 Classify post-fetch format.** Add `src/shared/video-format.ts` and `src/shared/__tests__/video-format.test.ts`; test EN/KO question, reaction, list, unknown, hybrid, misleading title and conflicting chapters. Keep existing pre-click title menu behavior. **Requires:** R1, R7.3. **Depends on:** 1.1, 2.2.

## 3. Result contract and extractive fallback

- [ ] **3.1 Add source-linked result types and migration.** Modify `src/shared/types.ts` and message consumers; distinguish generated/extractive/unavailable mode, reason, coverage, source references, format and ordered items. Preserve existing video metadata, language, menu and actions. Add integration tests. **Requires:** R1, R2, R6, R7. **Depends on:** 2.2, 2.3.
- [ ] **3.2 Select relevant evidence by type.** Modify `src/offscreen/desert-ant.ts` and `src/offscreen/pipeline.ts`; test late answer/abstention, reaction evidence, list candidates, comparison exclusion, unknown and chapter-only sources. Remove the unconditional two-chapter list shortcut. **Requires:** R2–R6. **Depends on:** 2.1–2.3, 3.1.
- [ ] **3.3 Implement honest fallback.** Show labeled excerpts or creator chapters with model-unavailable/disabled reason; never call excerpts a generated summary. Keep all detected list items and flag incomplete coverage. **Requires:** R2.5–R2.6, R4, R6. **Depends on:** 3.2.

## 4. Local generated insights

- [ ] **4.1 Add versioned prompts and schema.** Add reviewable prompt artifacts under `src/offscreen/prompts/`; define type-specific structured output with evidence IDs and isolate untrusted transcript data. Test prompt construction and schema validation. **Requires:** R1–R6. **Depends on:** 0.3, 3.1–3.2.
- [ ] **4.2 Implement bounded local adapter.** Modify `src/offscreen/builtin-ai.ts` and `src/offscreen/pipeline.ts`; test multi-window generation across the recording, JSON parsing, invalid/missing source IDs, one repair, timeout, cleanup, language/model unavailability, and fallback. Respect the existing opt-in setting; no external AI inference call. **Requires:** R2, R3, R4, R5, R6, R7. **Depends on:** 4.1, 3.3.
- [ ] **4.3 Evaluate actual synthesis, not only mocks.** Run the enabled model on the same labeled development cases and distinct holdout cases. Apply the human rubric in `design.md` and report each case and missing runtime separately. If the local model cannot satisfy the goal, stop rather than closing this task with fallback output. **Requires:** R2.6, R8. **Depends on:** 4.2.

## 5. UI and navigation

> **Side Panel migration note (`docs/designs/side-panel-queue.md`):** Tasks 5.1 and 5.2 (DevTools Console card rendering via `src/content/console-ui/` and the `window.ytai.*` / `ytai.jump()` bridge) are **superseded** by the Side Panel Master/Detail UI (`entrypoints/sidepanel/`, `src/sidepanel/`). Two explicit overrides apply:
> - **R6.4 override:** The Side Panel keeps `open-jev` text verdicts (`CONFIRMED`, `EXAGGERATED`, `MYTH / CLICKBAIT`, `SPOILER`) with explicit per-video fallback provenance while removing numeric bait scores.
> - **R7.4 override:** Copy action and `ytai.jump()` seeking are removed in favor of non-clickable thumbnails, a read-only timeline, and a plain new-tab YouTube link; Watch Queue integration was subsequently restored exclusively via the Detail-view `"Add to queue"` button (`docs/designs/add-to-youtube-queue.md`).
> Future format-specific headings (R1.3) and `coverage` will render inside `src/sidepanel/DetailView.tsx` once Task 3.1 lands.

- [ ] **5.1 Render type-specific results.** *(Superseded for DevTools Console by `docs/designs/side-panel-queue.md`; adapt for `src/sidepanel/DetailView.tsx` once Task 3.1 lands.)* Test Korean/English headings, attribution, mode/coverage, and honest fallback rendering. **Requires:** R1, R2, R6, R7. **Depends on:** 3.1–3.3.
- [ ] **5.2 Support long lists and correct jumps.** *(Superseded by `docs/designs/side-panel-queue.md` — `entrypoints/ytai-main.content.ts` and `ytai.jump(n)` removed per R7.4 override; Detail view renders a read-only timeline.)* **Requires:** R4.4, R7.4. **Depends on:** 5.1.
- [ ] **5.3 Correct model-status guidance if needed.** Modify `src/options/SettingsPanel.tsx` only after checking real Chrome/Edge and offscreen behavior; preserve default and stored user choice. **Requires:** R2.5, R7.2–R7.3. **Depends on:** 0.3, 4.2.

## 6. Verification and acceptance

- [ ] **6.1 Run automated checks.** Run `bun run test`, `bun run typecheck`, `bun run build`, `bun run build:edge`. Record actual per-command outcomes and address regressions. **Requires:** R8.4. **Depends on:** implementation tasks.
- [ ] **6.2 Test real extension and network boundaries.** In each available Chrome/Edge environment, verify model status and enabled/disabled/unavailable modes, EN/KO, timeline navigation/copy, and no external AI inference traffic. Record versions and untested cases explicitly. **Requires:** R2, R4, R6–R8. **Depends on:** 4.2, 5.1–5.3, 6.1.
- [ ] **6.3 Run paired quality gate.** Compare baseline and candidate on identical labeled inputs with the rubric in `design.md`, including an untouched holdout. Record each case's template, usefulness, semantic support, missed/extra recommendations, timestamp validity and limitations, separately for generated and fallback modes. **Requires:** R8.1–R8.3. **Depends on:** 0.2, 4.3, 6.2.
- [ ] **6.4 Review acceptance with the user.** Confirm every approved requirement has observed evidence, all applicable checks pass, and any unsupported browser/model remains disclosed. Generated-summary quality must pass; fallback alone is not feature completion. **Requires:** R1–R8. **Depends on:** 6.1–6.3.

## Traceability overview

| Requirement | Primary tasks |
| --- | --- |
| R1 — video type | 2.3, 3.1–3.2, 5.1 |
| R2 — generated insight and fallback | 0.3, 2.2, 3.2–3.3, 4.1–4.3, 5.1 |
| R3 — questions | 1.1, 3.2, 4.2–4.3 |
| R4 — recommendation lists | 1.2, 2.1, 3.2–3.3, 4.2–4.3, 5.2 |
| R5 — reactions | 1.1, 3.2, 4.2–4.3 |
| R6 — evidence and uncertainty | 2.1–2.2, 3.1–3.3, 4.1–4.2, 5.1 |
| R7 — local operation and interaction | 0.3, 3.1, 4.2, 5.1–5.3, 6.2 |
| R8 — verification | 0.2–0.3, 1.1–1.2, 4.3, 6.1–6.4 |
