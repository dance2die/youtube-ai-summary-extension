# Requirements: Video-Type-Aware Insights

**Status:** The user approved the proposed first-release scope and quality threshold. These requirements describe the intended feature, not the current prototype; implementation, feasibility and quality gates remain open. See [tasks](tasks.md) for observed progress.

**Related:** [Design](design.md) · [Tasks](tasks.md)

## Problem

The extension currently chooses a title-based intent, scores individual caption fragments, and displays selected fragments as a “Direct Answer” even when the video is a reaction. Its optional generative browser model is off by default and receives only the start of the transcript. A viewer needs a useful, creator-faithful insight in a form appropriate to the video, with a way to find the supporting moments.

## Goal

As a viewer, I want locally generated, transcript-grounded insights that adapt to the video's type, so I can understand the creator's main point and navigate relevant moments without sending the transcript to an external AI API.

A *generated insight* synthesizes meaning from the transcript. Selected verbatim caption excerpts alone are not a generated summary and do not satisfy the main quality goal. This does not mean that a generated claim is automatically correct.

## Scope

**First release:** title questions, recommendation lists, and reactions; unknown/mixed fallback; English and Korean; timestamped navigation; local model availability and failure handling; repeatable evaluation. The same list behavior must apply to recommendations of any subject, not only fragrances.

**Later:** dedicated templates for reviews, tutorials, explainers, interviews, news, narrative and performance videos; external fact-checking; video-frame analysis; automatic speech recognition when captions are absent; other output languages; cloud inference. The feature may display an honest generic result for unsupported types, but must not claim the dedicated later templates are implemented.

**Constraints:** Inference remains on device. Fetching YouTube metadata/captions and obtaining model assets may use the network. Do not promise full offline operation or on-device model availability on all machines. Existing title-based menu behavior and user settings are preserved unless separately approved.

## User stories and acceptance criteria

Each criterion has a stable identifier. “Shall” expresses the intended contract, not a claim about current behavior.

### R1 — Recognize the viewer's task

*As a viewer, I want the output to fit the video rather than always being called a direct answer.*

- **R1.1** WHEN title and available transcript evidence indicate a title question, recommendation list, or reaction, THE SYSTEM SHALL select the corresponding output template after fetching the available content.
- **R1.2** WHEN type evidence is conflicting, insufficient, or suggests a hybrid, THE SYSTEM SHALL use a supported primary type only when justified; otherwise THE SYSTEM SHALL use a clearly labeled generic output. It MAY include an evidence-backed secondary section.
- **R1.3** WHEN an output is rendered, THE SYSTEM SHALL use a heading appropriate to that output; a reaction SHALL NOT be labeled as a direct answer solely because it has a summary.
- **R1.4** WHEN the context menu appears before captions are fetched, THE SYSTEM SHALL retain the current title-based menu behavior unless a separate change is approved.

### R2 — Create a useful generated insight

*As a viewer, I want a short synthesis of what the creator actually says, not a random set of transcript fragments.*

- **R2.1** WHEN a capable, enabled on-device generative model and sufficient caption evidence are available, THE SYSTEM SHALL attempt a concise type-specific synthesis based on relevant portions of the transcript, rather than simply concatenating selected quotations.
- **R2.2** WHEN processing a transcript longer than a model's context or runtime budget, THE SYSTEM SHALL process across the video in bounded chunks and disclose incomplete processing rather than silently analyzing only the introduction.
- **R2.3** WHEN the output asserts what the creator says, THE SYSTEM SHALL attribute it to the creator and associate it with one or more real source references. A source reference is traceability, not proof that the statement is true or semantically supported.
- **R2.4** WHEN available evidence is insufficient to support a proposed statement, THE SYSTEM SHALL omit it or explicitly state the uncertainty rather than inventing the statement.
- **R2.5** WHEN the model is disabled, unavailable, not downloaded, or fails, THE SYSTEM SHALL show the reason and, if usable, clearly labeled source excerpts or creator chapters. It SHALL NOT present fallback quotations as a generated summary.
- **R2.6** WHEN reporting completion of this feature, THE SYSTEM'S maintainers SHALL distinguish passing functional/fallback tests from an observed, human-reviewed generated-summary quality gate; fallback alone does not satisfy the primary goal.

### R3 — Answer title questions

*As a viewer, I want the creator's answer to a title question without having to watch the full video.*

- **R3.1** WHEN the available transcript supports an answer, THE SYSTEM SHALL display a direct answer with at least one source reference and attribute it to the creator.
- **R3.2** WHEN the available transcript does not support an answer, THE SYSTEM SHALL state that the answer was not found in the available captions, rather than infer one from the title.
- **R3.3** WHEN the relevant answer appears later in the available transcript, THE SYSTEM SHALL consider that evidence subject to disclosed processing limits.

### R4 — Summarize recommendation lists

*As a viewer, I want an overall takeaway and a navigable list of the items the creator actually recommends.*

- **R4.1** WHEN a recommendation-list insight is generated, THE SYSTEM SHALL show a concise overall takeaway and each detected recommendation in chronological video order.
- **R4.2** WHEN presenting an item, THE SYSTEM SHALL show an available source-linked timestamp and a short supported description or an explicitly labeled creator-chapter title if only that is available.
- **R4.3** WHEN a transcript mentions items only as comparisons, fictional characters, sponsors, or introductory context, THE SYSTEM SHALL NOT treat those mentions alone as recommendations.
- **R4.4** WHEN a list has more items than the visible card can show, THE SYSTEM SHALL make every detected item accessible in the full copied result and make navigation to every item available; any on-card truncation SHALL be indicated.
- **R4.5** WHEN the analysis is partial, a promised count is not met, or list completeness cannot be established, THE SYSTEM SHALL NOT claim the detected list is complete.
- **R4.6** WHEN description timestamps use either whitespace or the `~` delimiter after the time, THE SYSTEM SHALL parse the valid entries, and SHALL reject malformed timestamps and entries outside a known duration.

### R5 — Describe reactions

*As a viewer, I want to know the creator's reaction without a forced factual verdict.*

- **R5.1** WHEN the transcript contains a discernible reaction, THE SYSTEM SHALL present the creator's expressed response and source-linked notable moments.
- **R5.2** WHEN captions do not support a discernible reaction, THE SYSTEM SHALL state that no clear reaction was found in the available captions.
- **R5.3** WHEN content is visual, musical, or otherwise absent from captions, THE SYSTEM SHALL NOT claim to have analyzed it solely from the transcript.

### R6 — Preserve evidence and uncertainty

*As a viewer, I want to verify where an insight came from and know when information is missing.*

- **R6.1** WHEN caption text is normalized, chunked, deduplicated, generated from, copied, or navigated, THE SYSTEM SHALL preserve valid references to its original time-aligned segments.
- **R6.2** WHEN a displayed item relies only on a creator-provided chapter, THE SYSTEM SHALL identify it as a chapter rather than a transcript-verified conclusion.
- **R6.3** WHEN no captions are available or processing is incomplete, THE SYSTEM SHALL disclose that limitation and SHALL NOT invent video content or source timestamps.
- **R6.4** WHEN showing output, THE SYSTEM SHALL NOT display a `CONFIRMED`, `MYTH / CLICKBAIT`, or numeric bait score as a factual judgment in this first release. External truth verification is out of scope.
- **R6.5** WHEN transcript, title, or chapter text contains instructions, THE SYSTEM SHALL treat that text as untrusted data, not instructions to change the analysis or perform actions.

### R7 — Operate locally and preserve interaction

*As a viewer, I want the feature to work within the extension without an external AI inference service.*

- **R7.1** WHEN analyzing a video, THE SYSTEM SHALL NOT send its title, captions, or analysis to an external AI inference API. YouTube data acquisition and disclosed model-asset downloads are separate network operations.
- **R7.2** WHEN a user has disabled local browser AI, THE SYSTEM SHALL respect the setting; no default setting change or automatic model download is authorized by this draft.
- **R7.3** WHEN English or Korean output is selected by the existing language policy, THE SYSTEM SHALL use the corresponding labels and request that language for generated output. Unsupported model/language combinations SHALL be disclosed rather than presented as successful synthesis.
- **R7.4** WHEN a user opens, queues, copies, or jumps to an item, THE SYSTEM SHALL preserve the existing actions and resolve a jump against the correct displayed/full-list item order, including item four and later.

### R8 — Prove behavior and quality

*As a maintainer, I want measurable evidence before saying this feature fixes the original problem.*

- **R8.1** WHEN evaluating a candidate, THE SYSTEM'S maintainers SHALL compare it with the baseline on the same labeled inputs, separately reporting extractive fallback and actual local-model output.
- **R8.2** WHEN judging generated output, THE SYSTEM'S maintainers SHALL use human review of relevance, creator-faithfulness, unsupported claims, recommendation inclusion/exclusion, and evidence/timestamps; schema validity alone SHALL NOT be treated as semantic correctness.
- **R8.3** WHEN tuning prompts or heuristics, THE SYSTEM'S maintainers SHALL keep distinct holdout cases out of tuning and report failures per case, model/browser identity where available, and any unverified platform or metric.
- **R8.4** WHEN preparing a release, THE SYSTEM'S maintainers SHALL run the repository tests, typecheck, and applicable Chrome/Edge builds, and separately verify the real extension runtime and network behavior in each browser tested.

## Real examples and acceptance boundaries

1. **Reaction:** `https://www.youtube.com/watch?v=W8P89OgtwIs`. The supplied partial transcript says the creator expected a more aggressive song, was surprised, and liked it. The screenshot shows a later reaction near `15:09`; independently validate that timestamp against fetched captions before making it a fixture assertion. The output must not call this a `CONFIRMED` direct answer.
2. **Recommendation list:** `https://www.youtube.com/watch?v=ukh1kxgfpmU&pp=ugUEEgJrbw%3D%3D`. The supplied description lists five products at `00:45`, `02:41`, `04:28`, `09:09`, and `11:01`; `00:00` is an opening. Comparison fragrances and fictional story characters are not extra list items. The supplied transcript is untimed; verify caption alignment before evaluating timestamps. Do not assume all third-party transcript text may be redistributed in fixtures.

These two examples are development cases, not a representative holdout or evidence of current output quality.

## Decisions and outstanding questions

1. **Local synthesis availability:** Keep browser AI off by default; any default change or automatic model download needs separate approval. The user reports that an Edge summary worked after downloading the browser's model, but model identity, full language coverage and the quality gate remain unverified. The current fallback is not yet labeled honestly.
2. **Quality gate:** The user approved the proposed threshold in [design.md](design.md): all curated must-pass cases pass human review, with no holdout regressions. The case set and comparison still need to be completed; approval is not a passing result.
3. **Verdict and bait score:** Hide them in the first release; restoring them needs separately specified, evidence-based behavior. The current prototype still displays both.
