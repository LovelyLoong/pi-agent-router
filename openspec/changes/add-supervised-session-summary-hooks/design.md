<!-- markdownlint-disable MD013 -->

# Technical Design: Supervised Session Summary Hooks

## Context

Pi 0.80.6 prepares compaction/tree inputs in the host session, then emits `session_before_compact` or `session_before_tree`. If an extension returns a compatible result, Pi marks the saved entry `fromExtension` and skips default model generation. If a handler throws, `ExtensionRunner.emit()` reports the extension error but continues and can invoke the foreground summarizer. Therefore T110 must return explicit cancellation on Router failure rather than rely on thrown errors.

Router Service V2 already owns configured target selection, caller/session cancellation, fresh child processes, auth resolution, deadlines, terminal audit, and cleanup. Its Worker currently supports generic Agent and completion payloads, but generic completion messages cannot preserve Pi's selected-model-dependent branch budget or split-turn algorithm while keeping raw preparation private.

## Goals / Non-Goals

**Goals:**

- Make Router the only model-execution path for Pi compaction and tree summaries when the hooks request model work.
- Preserve Pi-compatible summary text, file details, first-kept entry, tokens, custom instructions, and from-extension evidence.
- Keep raw session inputs out of public task/descriptor/audit data.
- Cancel safely on all failures so existing session state/tree position remains unchanged.
- Reuse existing `ctx.compact()` callers without modifying context-resilience or workflow packages.

**Non-Goals:**

- Forking Pi core or changing compaction cut-point/tree collection policy.
- Adding an executable direct-completion fallback.
- Active-package cutover or competing-hook remediation before T113.

## Decisions

### D-001: Register both hooks in the Router extension

The Router extension registers `session_before_compact` and `session_before_tree` against its already-created Service V2 host. Handlers receive the current Pi `ExtensionContext`, event owner signal, private preparation data, and the service facade directly; no discovery round-trip or second Router/Supervisor instance is created.

### D-002: Add summary-specific private Worker capsules

Extend `AgentWorkerExecution` with:

- `session-compaction`: serializable compaction preparation plus optional custom instructions;
- `session-tree-summary`: raw selected branch entries, custom/replace instructions, and reserve-token policy.

The parent converts file-operation Sets to unique string arrays because Worker IPC uses JSON serialization. The Worker validates/reconstructs those Sets and imports Pi's public compaction APIs. These payloads remain inside the selected attempt capsule and never enter the descriptor, inspection, lifecycle events, or audit.

Both descriptors retain `jobClass: "completion"`; the new execution kinds describe how the isolated Worker prepares that completion, not a new public job class.

### D-003: Reuse Pi's compatible summarization algorithms inside the Worker

For compaction, the Worker calls Pi's exported `compact()` with the selected Router model/auth/thinking level and one AbortSignal. This preserves:

- initial versus previous-summary update prompts;
- custom focus instructions;
- split-turn history plus turn-prefix calls and merge format;
- file-operation rendering/details;
- `firstKeptEntryId` and `tokensBefore`.

For branch navigation, the Worker calls `generateBranchSummary()` with the selected model context window, raw entries, custom/replace instructions, reserve tokens, and the same AbortSignal. This preserves selected-model token budgeting, preamble, file-operation details, and empty/error semantics.

Usage aggregation is optional for these Pi helper calls because their public result does not expose underlying response usage; lifecycle/audit still records selected target and terminal cleanup.

### D-004: Public descriptors contain only minimized aggregates

A focused `src/service/session-summary.ts` module builds generic task contracts and descriptors:

- opaque random job IDs and hashed session owner IDs;
- `jobClass: "completion"`, interactive priority, process isolation, ephemeral retention, no dependencies/capabilities;
- finite route/attempt/overall budgets and descriptor deadline;
- `sensitive`, text-only, no-side-effect requirements;
- aggregate estimated tokens, serialized bytes, and item count only.

No summary text, instructions, entry IDs, paths, messages, tool data, or session IDs enter public metadata.

### D-005: Accept output only after cleanup and validate Pi invariants

The helper consumes the Service V2 stream to terminal, then requires successful status, confirmed cleanup, and the expected object result shape.

Compaction additionally requires a non-empty summary, exact original `firstKeptEntryId`, exact original `tokensBefore`, and JSON-safe details. Tree summary requires non-empty summary text; file details remain arrays. Invalid/missing output is a hook failure.

### D-006: Fail closed with explicit hook cancellation

Each hook catches discovery/admission/routing/IPC/execution/cancellation/cleanup/output errors. If the event signal was not intentionally aborted, it calls `ctx.ui.notify()` with a sanitized Router failure. It then returns `{ cancel: true }`.

This is required because throwing alone is swallowed by Pi's extension runner and could enable foreground fallback. Returning cancellation causes manual compaction to fail visibly, auto compaction to end without appending an entry, and tree navigation to keep its old leaf.

### D-007: Avoid unnecessary tree work

`session_before_tree` returns no result when `userWantsSummary` is false or `entriesToSummarize` is empty. Pi then navigates without model work. When summary is requested and entries exist, Router supplies the result. Existing `customInstructions`, `replaceInstructions`, and `label` remain owned by Pi; the hook consumes the first two and does not override the label.

If Pi's branch helper finds no convertible messages, the Worker returns its compatible `"No content to summarize"` result without provider inference.

### D-008: Bind cancellation to the hook/session lifecycle

Every submitted job uses the hook's `AbortSignal` and a finite descriptor deadline. Service V2's session-owned job requirement therefore validates, and caller cancellation propagates through Worker abort, confirmed process exit, and cleanup. `session_shutdown` still disposes the service domain and cancels any remaining work.

Split-turn model calls share one Worker controller and one job deadline; no first-call partial result reaches Pi.

### D-009: Existing callers need no rewrite; workflow hook composition requires activation order

`pi-context-resilience` calls `ctx.compact()` and registers no competing summary hook, so Router interception is central without caller changes.

`pi-repo-workflow` also calls `ctx.compact()`, but already registers a provider-neutral `session_before_compact` hook for its continuation ledger. Pi invokes handlers in extension order, retains the last non-empty result, and stops immediately on cancellation. Controlled activation SHALL therefore load Router before `pi-repo-workflow`:

- Router success followed by a workflow custom ledger result uses the workflow result while all Router model work remains supervised.
- Router success followed by workflow `native_fallback` retains the Router result and prevents foreground inference.
- Router failure returns cancellation and stops the chain before any fallback.

T113 must verify this package ordering from the effective Pi settings/filters. T110 changes neither workflow source nor active package order.

## Interfaces and File Map

- `src/worker/protocol.ts`: serializable summary execution contracts and validation.
- `src/worker/agent-worker.mjs`: selected-model compaction/tree execution and cancellation.
- `src/service/session-summary.ts`: private payload conversion, minimized task/descriptor construction, stream cleanup gate, output validation, and hook functions.
- `src/service/index.ts`: exports the focused integration seam for tests/extension use.
- `extensions/index.ts`: registers both hooks against the owned V2 service.
- `tests/service-v2-session-summary.test.ts`: fake-service hook semantics, privacy, cancellation, and no-fallback behavior.
- `tests/service-v2-worker-e2e.test.ts`: deterministic child Worker summary execution and cleanup.
- `tests/extension.test.ts`: hook registration/lifecycle integration.

## Data Flow

### Compaction

1. Pi prepares the cut point/messages/file operations and emits `session_before_compact`.
2. Router converts Set fields to private arrays and creates minimized aggregate metadata.
3. Service V2 selects a target and runs one completion-class job in a fresh Worker.
4. Worker reconstructs Pi preparation and calls `compact()` with Router-selected model/auth.
5. Service confirms process exit and cleanup, then publishes the result.
6. Router validates invariants and returns `{ compaction }`; Pi appends it with from-extension evidence.

### Tree summary

1. Pi collects abandoned-branch entries and emits `session_before_tree`.
2. If no summary was requested, Router returns without model work.
3. Otherwise raw entries stay in the private capsule and aggregate metadata enters the descriptor.
4. Worker calls `generateBranchSummary()` with selected-model budgeting.
5. After terminal cleanup, Router returns `{ summary: { summary, details } }`; Pi preserves label/navigation behavior and records from-extension evidence.

## Failure and Recovery

- Missing/unconfigured/compliance-degraded service: notify and cancel; no foreground execution.
- Payload too large or invalid: notify and cancel before session mutation.
- Caller/session abort: cancel and clean; suppress noisy notification for intentional abort.
- Deadline/Worker failure: notify and cancel.
- Incomplete cleanup or malformed output: reject even if output exists.
- Rollback: restore prior local package commit/configuration selection; no live bypass is retained.

## Verification Strategy

- Protocol tests validate both new execution shapes and reject malformed serializable preparation.
- Fake-service tests assert descriptor validity, owner signal/deadline, exact empty capability manifest, private sentinel absence from task/descriptor/audit, success mapping, non-summary skip, and explicit cancellation for every failure class.
- Deterministic Worker E2E proves real child-process compaction/tree execution, split-turn behavior, cancellation, confirmed cleanup, and no attempt residue.
- Extension tests prove both handlers are registered and session shutdown remains ordered.
- Static checks prove Router is the only direct Pi summary execution source and no foreground fallback is called from the handlers.
- Run changed-file LSP, focused tests, exact Node 24 `npm run check`, protected-source Biome stdin verification if required, audit, strict OpenSpec, diff/UTF-8, and process/temp residue checks.

## Open Questions

- Pi 0.80.6 resolves foreground auth before the manual compaction hook and requires a foreground model for summarized tree navigation. This does not execute foreground inference, but it is a host precondition Router cannot remove without a Pi core change. Treat as documented compatibility behavior, not a T110 bypass.
- No blocking design question remains. T113 must enforce the documented Router-before-workflow order and reject any additional unreviewed competing summary hook.
