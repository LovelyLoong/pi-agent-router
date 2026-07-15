<!-- markdownlint-disable MD013 -->

# Supervised Session Summary Hooks Specification Delta

## ADDED Requirements

### Requirement: AC-001 Router owns Pi summary model work through Service V2 hooks

The Router extension SHALL register `session_before_compact` and `session_before_tree` handlers and SHALL submit every requested model-backed compaction or branch summary as a configured Service V2 `completion` job. The handlers SHALL NOT call the foreground summarizer, construct another Router/Supervisor, or retain an executable direct-completion fallback.

#### Scenario: A manual or automatic compaction is prepared

- **WHEN** Pi emits `session_before_compact` for manual, threshold, or overflow recovery
- **THEN** Router submits one owner-bound completion-class job and returns a Pi-compatible from-extension compaction only after terminal cleanup

#### Scenario: Tree navigation does not request a summary

- **WHEN** Pi emits `session_before_tree` with `userWantsSummary === false`
- **THEN** Router performs no model job and permits ordinary navigation

### Requirement: AC-002 Compaction preserves Pi-compatible semantics in the selected Worker

The private selected-attempt payload SHALL preserve compaction messages, split-turn prefix, prior summary, custom instructions, file operations, settings, first-kept entry, and token metadata. The isolated Worker SHALL use Pi's compatible compaction algorithm with the Router-selected model/auth/thinking level and SHALL return non-empty summary text, exact first-kept/tokens values, and file-operation details.

#### Scenario: A repeated compaction updates an earlier summary

- **WHEN** preparation contains a previous summary and new messages
- **THEN** the Worker uses Pi's update-summary behavior and Router returns the original first-kept entry and token count

#### Scenario: A cut point splits a turn

- **WHEN** preparation contains a split-turn prefix
- **THEN** both history and prefix summarization complete inside one Worker/job/deadline and only the merged final result can reach Pi

### Requirement: AC-003 Branch summaries preserve Pi-compatible navigation behavior

When tree navigation requests a summary and has entries, the private selected-attempt payload SHALL retain those entries and custom/replace instructions. The selected Worker SHALL apply Pi's selected-model token budgeting, branch preamble, structured summary format, and cumulative file details. Router SHALL return the summary without overriding Pi's target, label, or navigation state.

#### Scenario: A summarized branch is abandoned

- **WHEN** the user chooses summarized `/tree` navigation
- **THEN** Router returns `{ summary, details }` after cleanup and Pi can append a from-extension branch summary at the selected target with the existing label behavior

#### Scenario: Entries contain no convertible messages

- **WHEN** Pi's branch helper finds no model messages
- **THEN** the compatible no-content summary is returned without foreground inference

### Requirement: AC-004 Summary metadata is minimized and private payloads remain private

Job/task/inspection/lifecycle/audit data SHALL contain only opaque identifiers, generic task kind/goal, aggregate token/byte/item counts, budgets, selected target, and terminal cleanup fields. Raw messages, session/entry IDs, prompts, summaries, instructions, file paths, tool calls/results, secrets, and hidden reasoning SHALL remain inside the private selected-attempt payload/result boundary.

#### Scenario: Private source contains a sentinel secret and path

- **WHEN** a summary job is inspected or audited
- **THEN** the sentinel is absent from descriptor/task/owner/job IDs/progress/audit while the selected Worker still receives the private payload

### Requirement: AC-005 Cancellation, deadline, cleanup, and failures are fail-closed

Every summary job SHALL use an opaque session owner with bound policy, process isolation, ephemeral retention, no dependencies/capabilities, the hook/session AbortSignal, and finite route/attempt/overall/deadline budgets. Router SHALL accept output only after success and confirmed cleanup. Any discovery, compliance, admission, routing, IPC, execution, cancellation, timeout, cleanup, or output-validation failure SHALL visibly cancel the hook so Pi preserves existing state and does not run foreground fallback.

#### Scenario: The caller aborts during summarization

- **WHEN** the event signal aborts while the job is queued or running
- **THEN** Service V2 cancels through confirmed Worker exit/cleanup, no late result is applied, and the hook returns cancellation

#### Scenario: An extension handler cannot produce a valid Router result

- **WHEN** the service fails or reports incomplete cleanup/malformed output
- **THEN** Router emits a sanitized visible failure and explicitly returns `{ cancel: true }` rather than throwing into Pi's swallow-and-fallback extension path

### Requirement: AC-006 Existing compaction triggers remain compatible and T110 is reviewable

Manual/threshold/overflow compaction plus context-resilience/workflow-triggered `ctx.compact()` SHALL all traverse the same Router hook without changes to those caller packages. When the provider-neutral `pi-repo-workflow` ledger hook is active, controlled activation SHALL order Router before workflow so a custom ledger result overrides Router while workflow native-fallback retains the supervised Router result. Deterministic tests SHALL cover protocol, real Worker execution, privacy, cancellation, cleanup, no-summary navigation, and failure cancellation. Exact evidence, local commits, rollback boundary, and pending human acceptance SHALL be recorded without active configuration or remote mutation.

#### Scenario: Context-resilience requests early compaction

- **WHEN** an existing extension calls `ctx.compact()`
- **THEN** Pi emits the Router-owned hook, the supervised result is marked from-extension, and caller completion/error callbacks keep their existing behavior

#### Scenario: Workflow supplies a provider-neutral ledger summary

- **WHEN** controlled activation enables both Router and `pi-repo-workflow` summary hooks
- **THEN** Router is ordered first, the valid workflow custom result may override it, and a workflow native-fallback cannot invoke foreground inference

#### Scenario: T110 review handoff is prepared

- **WHEN** all focused/full/type/lint/audit/OpenSpec/privacy/residue checks pass
- **THEN** only T110 is marked complete in the operational ledger, T111 remains pending, and no paid probe, activation, push, merge, publication, main mutation, or human acceptance is claimed
