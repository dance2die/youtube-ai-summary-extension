# Design: Video-Type-Aware Insights

**Status:** The user approved the first-release scope and proposed quality threshold. The design describes future work, not completed implementation. [Requirements](requirements.md) define the intended behavior; [tasks](tasks.md) record observations and open gates. The user reports a working Edge summary after downloading the browser model; complete feasibility and output quality remain unverified.

## Objective

Replace the one-size-fits-all caption-fragment display with a type-aware, source-linked insight. A capable local generative model is needed for actual synthesis; a labeled extractive fallback is useful but is not proof that the primary goal is met (R2, R8).

## Current integration points

| Existing path | Observed role / issue | Proposed responsibility |
| --- | --- | --- |
| `src/shared/classifier.ts` | Pre-fetch title intent and language | Preserve menu contract; do not conflate intent with format |
| `src/offscreen/caption-fetcher.ts` | Fetches captions and parses description lines; `~` timestamp delimiter currently not supported | Parse valid timestamp hints and retain caption timing |
| `src/offscreen/pipeline.ts` | Fetches, scores fragments, optionally synthesizes, then invokes verdict scorer | Orchestrate format detection, evidence, local synthesis/fallback, and result creation |
| `src/offscreen/desert-ant.ts` | Gist topic tag and deterministic fragment selection; two chapters trigger a generic chapter list | Keep topic separate; replace the unconditional chapter shortcut with type-aware evidence selection |
| `src/offscreen/builtin-ai.ts` | Optional Prompt API; sends only first 2,200 characters | One local model boundary for structured, bounded type-specific synthesis |
| `src/shared/types.ts` | Fixed direct-answer/verdict/moments result | Extend/migrate result contract and message consumers together |
| `entrypoints/sidepanel/`, `src/sidepanel/` *(replaces removed `src/content/console-ui/M3Card.tsx`, `render.tsx`, `theme.ts`)* | Side Panel Master/Detail UI (`docs/designs/side-panel-queue.md`); keeps `open-jev` text verdicts without numeric bait scores (R6.4 override) and renders a read-only timeline (R7.4 override) | Render type-specific headings (R1.3), `coverage`, completeness, and provenance in `src/sidepanel/DetailView.tsx` once Task 3.1 lands |
| `entrypoints/youtube.content.ts`, `entrypoints/youtube-queue-bridge.content.ts` *(removed `entrypoints/ytai-main.content.ts`)* | Enqueues cards from YouTube menus, prefetches same-origin transcripts (`FETCH_YOUTUBE_TRANSCRIPT`), renders toasts, and dispatches Detail-view Watch Queue commands in MAIN world (`docs/designs/add-to-youtube-queue.md`; `window.ytai.*` / `ytai.jump()` bridge removed per `docs/designs/side-panel-queue.md` R7.4 override) | Preserve menu/enqueue/Watch Queue actions and align with the Side Panel read-only timeline |
| `src/shared/storage.ts`, `src/options/SettingsPanel.tsx` | Local browser AI defaults off; options surface | Respect current preference; show model status accurately; no default change without decision |

## Data flow

```text
Video card/title
    ↓ title-only menu intent (unchanged)
Fetch caption segments + description timestamp hints
    ↓
Normalize text into timestamped evidence windows; track coverage
    ↓
Classify format from title + evidence + chapter hints
    ↓
Select relevant windows / candidate items across the recording
    ↓
Enabled and available local generative model? ── no ─→ labeled extracts/chapters + reason
    │ yes
    ↓
Type-specific bounded JSON generation → validate schema and source IDs
    ↓                                 └─ invalid → one bounded repair → labeled fallback
Render/copy localized insight and source-linked timeline
```

The first release uses `question`, `recommendation-list`, `reaction`, and `unknown` as the primary output categories; a secondary category can record a supported hybrid. Topic remains a separate tag. Classifier rules are proposed and must be tested in English/Korean; confidence thresholds, tie-breaking and evidence precedence are not yet calibrated (R1).

### Evidence windows and coverage

- Retain original `TranscriptSegment` IDs or an equivalent stable source index and start/end seconds. Build overlapping, context-preserving text windows; references must resolve back to original segments even after merging/deduplication.
- Include relevant evidence from across the recording within an explicit token/time/chunk budget. A budget exhaustion or known gap sets coverage to partial; inability to measure coverage sets it to unknown. Never claim complete coverage merely because a few segments were processed.
- Validate creator description timestamp entries, including `MM:SS~ label` and `MM:SS label`; handle hour format, invalid fields, duplicate and out-of-range times. Creator-supplied chapter labels are hints, not independently verified recommendations.
- For a question, select candidate answer spans from throughout the transcript; abstain if unsupported. For a reaction, select expressed reactions rather than introductions and promotions. For lists, identify candidate items, deduplicate, keep first relevant chronological occurrence, and distinguish recommendations from comparisons. Preserve explicit ranking separately from chronological order. Any missing count or budget limit must be surfaced (R2–R6).

### Proposed data contract

This is a design sketch, not existing code or a promise of automatic factual verification:

```ts
type VideoFormat = "question" | "recommendation-list" | "reaction" | "unknown";
type Coverage = "complete" | "partial" | "unknown";
type EvidenceRef =
  | { kind: "caption"; segmentIds: string[]; startSeconds: number; endSeconds: number }
  | { kind: "creator-chapter"; chapterId: string; startSeconds: number };

interface InsightStatement {
  text: string;
  evidence: EvidenceRef[];
}
interface InsightItem extends InsightStatement {
  seconds: number;
  rank?: number;
}
interface InsightResult {
  format: VideoFormat;
  secondaryFormat?: VideoFormat;
  heading: string;
  mode: "generated" | "extractive" | "unavailable";
  reason?: string;
  coverage: Coverage;
  insight?: InsightStatement;
  items: InsightItem[]; // chronological; no silent item cap
}
```

Migrate `AnalysisResult`, message types, rendering and copy together, retaining `video`, `intent`, `outputLang`, topic and action behavior as needed. A generated statement and generated item description require real, resolvable source references; a chapter-only entry is labeled accordingly. Validate references and timestamps programmatically. **ID resolution does not establish semantic entailment:** human evaluation checks whether evidence supports the claim. Do not force a fabricated result into a required `directAnswer` or non-null verdict.

## Local inference design

1. Respect `useBuiltInAI`; do not turn it on or initiate a model download by default without a separate product decision. Detect status in the actual offscreen execution context, not only the settings page.
2. Use `src/offscreen/builtin-ai.ts` as the single adapter. Record browser/build and model revision if the platform exposes it; otherwise record `unknown`, not a guessed model ID. Do not route analysis to any remote inference API.
3. Keep versioned system rules and type-specific prompt artifacts separate from the fenced, untrusted title/transcript/chapter data. The model gets no tools or authority to act on instructions embedded in video content.
4. Use bounded calls per window and a bounded aggregation step spanning the available recording. Ask for structured JSON with references to supplied evidence IDs. Use browser schema constraints where actually supported; otherwise parse JSON and validate the same contract locally. Do not regex-scrape free-form prose.
5. Reject missing/unknown evidence IDs, malformed schema, invalid timestamps and impossible output; try one repair at most, then expose a labeled fallback and reason. Keep model output validation separate from semantic human review.
6. Destroy sessions; define bounded time/chunk/repair budgets during the feasibility spike. Handle absent model, disabled setting, download required, unsupported language, timeout and invalid output explicitly. No fallthrough to remote AI (R2, R6, R7).

**Feasibility gate:** Before committing to this adapter as sufficient, run an actual local-model spike in the extension's offscreen context for English and Korean on the supplied videos. Record browser version, availability, returned output, coverage and observed limitations. If no available on-device model can produce an acceptable synthesized output, stop and revisit the local-model approach with the user; do not mark fallback-only work as solving the main problem. Chrome and Edge model APIs/availability differ and require separate observation.

## Presentation and failure states

- Show a heading by format: Direct Answer, Recommendations, Creator's Reaction, or a generic label. Localize headings and copy text in Korean/English.
- Show the evidence-linked takeaway, followed by a chronological timeline in `src/sidepanel/DetailView.tsx`. A preview can cap visible rows only when it tells the user more exist. *(Note: `ytai.jump(n)`, Copy action, and Text.js DevTools rendering were removed in `docs/designs/side-panel-queue.md`; Watch Queue integration was restored in Detail view via `docs/designs/add-to-youtube-queue.md`.)* (R4, R7).
- Present `generated`, `extractive`, or `unavailable` and relevant reason. Show `partial` or `unknown` coverage where appropriate. No transcript means no invented summary; chapter-only items remain identified as creator chapters (R2, R6).
- Hide current verdict and numeric bait display in this release rather than mapping missing information to CONFIRMED. The extension is not a fact-checker (R6).

## Example oracle and edge cases

- The reaction development case is `https://www.youtube.com/watch?v=W8P89OgtwIs`. The user-provided partial transcript supports surprise and liking the song. Screenshot `15:09` is a provisional reference, not verified caption alignment.
- The Korean list case is `https://www.youtube.com/watch?v=ukh1kxgfpmU&pp=ugUEEgJrbw%3D%3D`. Its creator description lists `00:45`, `02:41`, `04:28`, `09:09`, and `11:01` for five products; `00:00` is the opening. The provided transcript is untimed, so obtain actual caption segments before asserting alignment. Exclude comparison fragrances and fictional characters; do not invent per-item prices. The `~` delimiter makes this a parser regression test.
- Additional cases: late answer, unanswered question, question/list hybrid, chaptered non-list, list without chapters, more than ten items, missing/partial captions, long transcript budget, misleading title, visually dependent content, disabled/unavailable model, invalid structured response, Korean and English. Use distinct, real holdout videos where possible.
- Only store minimal fixtures where permitted; preserve case provenance, source coverage and expected evidence. Do not embed large third-party transcripts in the repository without checking permissions.

## Verification and release gate

1. **Deterministic tests:** parser, format decisions and ambiguity, source IDs/timestamps, chapter provenance, list deduplication/order, no silent limits, fallback states, bounded repair, message/result migration, localized rendering, full copy and jump index. Existing classifier/menu and YouTube DOM tests remain passing.
2. **Baseline vs candidate:** Run the same versioned development fixtures and untouched holdout cases through the unmodified baseline and candidate. Report results by case and by mode. Store fixture provenance and prompts separately from source input; the transcript itself must contain the relevant answer. Do not tune on holdout.
3. **Human quality rubric:** For each required case, inspect the actual generated result and source. A case passes only if: appropriate template; main insight supported and useful; no material invented claim; expected recommendations present with no comparison-only extras for that case; cited timestamp resolves to the relevant source; partial/unavailable states are honest. Record pass/fail and reasons, not only an aggregate score. Baseline and candidate must be reviewed with the same rubric.
4. **Approved gate:** Every manually labeled must-pass case must pass in actual generated mode; no holdout case may regress from baseline. A fallback-only pass cannot close the feature. If cases, model, language or browser cannot be exercised, mark those results `not tested` and keep the gate open. Approval is not an observed pass or a guarantee for all videos.
5. **Commands:** `bun run test`, `bun run typecheck`, `bun run build`, `bun run build:edge`. Report each observed result independently. Run the unpacked extension in Chrome and Edge separately and inspect offscreen model availability, list navigation, copying, and network requests to confirm no external AI inference. Any unavailable browser/model/network test is reported as unverified.

## Decisions and risks

- **Setting default / model download:** Preserve the off default; changing it or initiating a download requires separate approval. Generated mode must still pass the feasibility and quality gates in a supported, explicitly enabled environment.
- **Model and language support:** Browser APIs and model revisions may vary or be unavailable. The user's Edge summary report is encouraging but does not establish model identity, English/Korean coverage, or quality across cases. If the spike fails, consult the user before selecting another local engine.
- **Confidence and correctness:** heuristic type detection and even cited local-model outputs can be wrong. Use abstention, partial coverage, negative cases and human semantic review; no claim of external verification.
- **Visual content:** caption-based insights cannot explain silent demonstrations or untranscribed music.
- **Long lists / long videos:** bounded processing and limited console height are necessary; omissions must be visible and all detected entries remain copyable/navigable.

## References

- Kiro-style requirements → design → trackable tasks: https://kiro.dev/docs/specs/
- Browser API documentation: https://developer.chrome.com/docs/ai/prompt-api and https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api
