<!-- markdownlint-disable MD013 -->

# Change Proposal: Add Supervised Session Summary Hooks

## User Intent

Complete global Supervisor task T110 by making the Router extension own Pi's `session_before_compact` and `session_before_tree` model work. Manual, automatic, context-resilience-triggered, and workflow-triggered summaries must run as bounded Service V2 jobs, preserve Pi-compatible results, keep raw session material private, and fail closed without falling back to the foreground summarizer.

## Why

T107-T109 established one long-lived Supervisor lifecycle domain, compliance admission, and migrated `pi-sessions`. Pi core still performs compaction and branch summarization with its foreground model unless an extension supplies the public hook result. That leaves two high-value Pi-model paths outside Router admission, target selection, process isolation, cancellation escalation, cleanup barriers, and redacted audit.

Pi 0.80.6 exposes both required hooks and provides prepared compaction/tree inputs. Router can therefore intercept the model work without changing Pi core or rewriting context-resilience/workflow callers that already use `ctx.compact()`.

## Scope

### In Scope

- Add private Worker execution capsules for Pi compaction and branch-summary preparation data.
- Execute Pi-compatible compaction and branch-summary algorithms inside the selected isolated Worker with Router-selected model/auth.
- Register Router-owned `session_before_compact` and `session_before_tree` handlers.
- Submit opaque, owner-bound, finite-deadline, process-isolated, ephemeral Service V2 completion jobs with minimized public task contracts.
- Preserve previous-summary updates, split-turn summaries, custom instructions, replacement instructions, file-operation details, first-kept entry, token metadata, and branch labels.
- Skip model work when tree navigation does not request a summary or contains no summarizable entries.
- On discovery/admission/routing/execution/cleanup failure, notify visibly and return cancellation so Pi preserves the current session/tree position and cannot invoke its foreground fallback.
- Cover manual/threshold/overflow compaction, branch navigation, caller cancellation, cleanup gating, privacy, fake-provider execution, and compatibility with context-resilience/workflow-triggered `ctx.compact()`.
- Record exact local evidence and update the Supervisor work ledger only after verification.

### Non-Goals

- Modifying Pi core, context-resilience, or `pi-repo-workflow` source.
- Migrating Hermes (T111), pi-web-access (T112), or activating packages/settings/attestations (T113).
- Changing Pi's compaction cut-point or tree-entry collection algorithms.
- Allowing foreground-model fallback after a Router hook has admitted summary work.
- Paid model probes, active configuration changes, pushes, merges, publication, tags, releases, `main` mutation, or human-acceptance claims.

## Capabilities

### New Capability

- `supervised-session-summary-hooks`: Router supplies Pi-compatible compaction and branch-summary hook results through one supervised, private, cleanup-gated execution boundary.

### Modified Capabilities

- `agent-worker`: supports private compaction/tree-summary execution capsules in addition to Agent and generic completion capsules.
- `router-extension`: owns both public Pi summary hooks and their fail-closed behavior.

## Constraints and Assumptions

- Baseline: Router continuation commit `5d21a9dd0dcb74b11e767db1c9379656545d7dc1`, Pi `0.80.6`, and Node `v24.14.1`.
- `openspec/changes/add-global-agent-supervisor/` remains read-only historical evidence.
- The existing continuation branch/worktree and one-Agent sequential lane remain authoritative.
- Raw `CompactionPreparation`, branch entries, messages, summaries, instructions, file paths, and tool content are private execution data; only aggregate counts/bytes/tokens and generic task metadata may enter descriptors/audit.
- The Worker IPC protocol uses JSON serialization, so Set-valued file operations must cross as bounded arrays and be reconstructed only inside the Worker.
- Pi 0.80.6 still requires an active foreground model, and manual compaction resolves its auth before firing the hook; the hook nevertheless performs no foreground inference and Router remains the model-work target authority.
- Service V2 terminal output is accepted only after `status === "succeeded"` and `cleanupComplete === true`.

## Impact

- **Code:** Worker protocol/execution, a focused session-summary module, and Router extension hook registration.
- **Tests:** protocol, deterministic Worker E2E, hook descriptor/privacy/result/failure/cancellation, extension registration, and context-trigger compatibility.
- **Docs/operations:** Router architecture/operations and the global Supervisor ledger after final evidence.
- **Runtime:** source-only until T113; no installed package or active settings mutation in this Change.

## Risks

- A malformed compaction result could discard context. Mitigation: preserve Pi's own preparation metadata and algorithms, validate non-empty output plus exact first-kept/tokens fields, and cancel before Pi appends anything on failure.
- Extension exceptions are swallowed by Pi's runner and would permit default fallback. Mitigation: catch every hook failure, emit a sanitized visible notification, and explicitly return `{ cancel: true }`.
- Large private payloads can exceed configured IPC limits. Mitigation: retain Service V2 size enforcement, fail visibly without foreground fallback, and test the bounded failure path.
- Split-turn compaction may require two model calls within one Worker. Mitigation: keep them under one job/process/deadline and publish no output until both complete.
- `pi-repo-workflow` already provides a provider-neutral custom ledger compaction hook. Pi retains the last non-empty hook result, so controlled activation must order Router before workflow: a valid workflow ledger result overrides Router, while workflow native-fallback leaves the supervised Router result in place. T113 must verify that order; T110 does not mutate active packages.
