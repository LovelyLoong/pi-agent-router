<!-- markdownlint-disable MD013 -->

# Supervised Compaction and Tree Summaries

## Status and boundary

Global Supervisor task T110 adds Router-owned handlers for Pi 0.80.6 `session_before_compact` and `session_before_tree`. The implementation is committed/tested source only until T113 audits the effective package set, backs up settings, verifies hook order, creates compliance evidence, and performs controlled activation.

No active Pi settings, Router configuration, attestations, or installed npm files are changed by T110.

## Execution flow

For model-backed compaction or branch summarization:

1. Pi computes the cut point or abandoned branch and emits its public hook with an `AbortSignal`.
2. Router creates a minimized completion-class Service V2 descriptor containing opaque IDs, aggregate tokens/bytes/items, finite budgets, and no raw session data.
3. The raw Pi preparation/entries and instructions remain in the private selected-attempt capsule.
4. A fresh Worker resolves only the Router-selected model/auth and calls Pi's exported `compact()` or `generateBranchSummary()` algorithm.
5. Service V2 confirms Worker exit and cleanup before publishing output.
6. Router validates Pi invariants and returns the hook result. Pi stores it as from-extension evidence.

Compaction preserves previous-summary updates, custom focus, split-turn history/prefix merge, file-operation details, `firstKeptEntryId`, and `tokensBefore`. Tree summaries preserve custom/replacement instructions, selected-model budgeting, branch preamble, cumulative file details, and Pi-owned label/navigation state.

Tree navigation submits no job when the user did not request a summary or there are no abandoned entries.

## Privacy

Public descriptor, inspection, lifecycle, and audit surfaces may contain:

- opaque job/session-owner IDs;
- generic task kind and goal;
- aggregate token, byte, and item counts;
- budgets, selected target, terminal status, and cleanup fields.

They must not contain raw messages, entries, entry/session IDs, prompts, prior summaries, custom instructions, labels, file paths, tool calls/results, secrets, or hidden reasoning. Worker IPC remains bounded by Supervisor configuration; an oversized private capsule fails closed.

## Failure, cancellation, and state safety

Pi's extension runner catches thrown handler errors and may continue to its default foreground summarizer. Router therefore never relies on throwing from these hooks.

Discovery, compliance, admission, routing, IPC, execution, timeout, cleanup, and output-validation failures produce one generic sanitized notification and return `{ cancel: true }`. Pi then preserves the current session/tree position and cannot invoke foreground fallback. Intentional event cancellation suppresses the extra notification.

Every job is session-bound, process-isolated, ephemeral, dependency/capability-free, finite-deadline, and linked to the hook signal. Output is rejected unless terminal status is `succeeded` and `cleanupComplete` is true.

## Context-resilience and workflow composition

`pi-context-resilience` calls `ctx.compact()` and has no competing summary hook. It automatically traverses Router's central handler without source changes.

`pi-repo-workflow` also calls `ctx.compact()` and already supplies a provider-neutral custom continuation-ledger compaction hook. Pi invokes extension handlers in package order and retains the last non-empty result. Controlled activation must therefore order packages as follows:

1. `pi-agent-router`
2. `pi-repo-workflow`

With that order:

- a valid workflow ledger result overrides the earlier Router result;
- workflow `native_fallback` returns no result, so the supervised Router result remains selected;
- Router failure cancels immediately and prevents every fallback.

T113 must verify this effective order and reject unreviewed competing `session_before_compact` or `session_before_tree` hooks. T110 does not modify workflow source or active package ordering.

## Pi 0.80.6 host preconditions

Pi currently requires an active foreground model for summarized tree navigation, and manual compaction resolves foreground-model auth before emitting the hook. This is a host precondition, not foreground inference: hook model work still uses only the Router-selected Worker target. Removing that pre-hook requirement would require a separately reviewed Pi core change.

The tree event does not carry branch-summary settings. Router reads the effective `branchSummary.reserveTokens` through Pi's public `SettingsManager` with the current project-trust state and does not write settings.

## Verification and rollback

The T110 deterministic gate covers descriptor validation, privacy sentinels, manual/threshold/overflow compaction, split turns, previous/custom summaries, no-content tree summaries, custom/replace/label behavior, no-work navigation, failure cancellation, a real child Worker, owner cancellation, confirmed cleanup, audit redaction, and extension registration.

Rollback before T113 is switching to the prior local commit/branch. After activation, restore the T113 settings backup and prior attestation/configuration set, then restart Pi. Do not add or retain a direct completion fallback.
