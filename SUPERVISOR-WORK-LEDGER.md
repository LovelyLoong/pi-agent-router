# Global Supervisor Single-Agent Work Ledger

## Operating decision

The developer selected a sequential single-Agent continuation on 2026-07-13 after the repository workflow's incomplete forward worktree-entry boundary repeatedly blocked otherwise valid local work.

- Work only in `C:\PiWorkbench\worktrees\pi-agent-router-supervisor-continuation`.
- Current branch: `work/add-global-agent-supervisor-continuation`.
- Verified baseline commit: `ce7fd7e0c49e3a461b69b7691012d23c9e49b9fb`.
- Stable `main` remains `3933dcf5c4e6b87a118dc1eebe3e4b23a843dbc1`.
- Use one Agent and one worktree; execute tasks sequentially.
- The project-local Pi settings disable the `pi-repo-workflow` extension and skills for this Router checkout.
- A trusted no-session Pi RPC startup verified zero workflow commands and zero extension errors after the project override; global Pi settings were not changed.
- Existing OpenSpec, verification, and HANDOFF artifacts are retained as read-only historical evidence.
- Local verified commits are allowed.
- The developer's superseding 2026-07-15 authorization permits uninterrupted T111-T117 execution, necessary fork/push/remote operations, and simple paid Provider smoke tests below 10,000 total tokens. Remote/public work remains staged for T116, controlled activation remains T113, and destructive/history-rewriting operations remain excluded.

## Outcome

Complete the Router-owned global Agent Supervisor so every full Agent, auxiliary completion, Router control-plane request, and migrated consumer uses one observable lifecycle domain with bounded admission, ownership, dependencies, quotas, deadlines, isolated execution, confirmed cancellation, cleanup barriers, compliance checks, and redacted audit evidence.

## Safety principles

1. One service instance owns one Supervisor and one job registry.
2. Every full Agent attempt uses a fresh child process and in-memory Pi session.
3. Parent capabilities remain explicit, bounded, revocable, and private.
4. Cancellation escalates from cooperative abort to confirmed process-tree exit.
5. No result, fallback, or release occurs before cleanup finishes.
6. Cleanup failure withholds success and becomes typed `cleanup_failed` with bounded janitor recovery.
7. Lifecycle and audit surfaces never persist prompts, tool payloads, secrets, hidden reasoning, or raw temporary paths.
8. Unknown, drifted, or non-compliant execution paths fail closed.

## Verified baseline

- [x] **T101 — Discovery and architecture:** requirements, affected call sites, decisions, criteria, task graph, and feasibility evidence were completed.
- [x] **T102 — Isolation feasibility:** Node 24 IPC, capability round-trip, cancellation races, Windows process-tree escalation, deletion retry, quarantine, and janitor behavior were demonstrated without paid providers.
- [x] **T103 — Contracts and configuration:** service/job/owner/dependency/attempt/lifecycle/retention/isolation contracts and strict V2 configuration/migration were implemented.
- [x] **T104 — Scheduling core:** singleton registry, owner tree, atomic transfer, dependency DAG, stable bounded priority queue, quotas, and inherited deadlines were implemented and tested.
- [x] **T105 — Isolated Worker:** fresh real child-local Pi AgentSession/completion execution, selected-target resolution, bounded V1 IPC, capability proxies, identity/schema/deadline/size checks, and private lifecycle boundaries were implemented.
- [x] **T106 — Finalization and cleanup:** single-flight finalization, creation/tool/cancel races, PID/nonce-owned process-tree escalation, confirmed exit, cleanup barrier, deletion retry, quarantine, degraded status, janitor, `cleanup_failed`, and cleanup-before-fallback ordering were implemented.

### T106 evidence

- Exact `npm run check`: 19 test files and 111 tests passed.
- Focused Worker lifecycle suites: 27/27 passed.
- Strict OpenSpec validation passed.
- `npm audit --audit-level=high`: 0 vulnerabilities.
- Project LSP reported no diagnostics.
- Lens reported no blocking error; reviewed state-machine complexity warnings remain.
- The successful full run left no new Router Worker process or attempt root.

## Sequential task state

- [x] **T107 — Service ownership and operations:** service V2 owns one Supervisor; binds caller/session/connection cancellation; implements stop-admission, bounded drain, reload, and shutdown; emits redacted lifecycle/audit; and exposes jobs/job/tree/audit/janitor/Doctor commands, typed inspection, and lightweight active/queued/degraded status.
- [x] **T108 — Compliance admission:** package/filter resolution, version/hash attestations, source rules, exemptions, activation gate, drift/degraded behavior, and remediation.
- [x] **T109 — pi-sessions migration:** move session ask, handoff, and auto-title to service V2 while preserving public contracts and private tools.
- [x] **T110 — Compaction/tree integration:** route Router-owned `session_before_compact` and `session_before_tree` work through supervised jobs.
- [x] **T111 — Hermes migration:** establish provenance and move background review to Router jobs with controlled ownership transfer.
- [ ] **T112 — pi-web-access migration:** establish v0.13.0 provenance and move Pi-model summary drafts to Router while retaining documented provider-native exemptions.
- [ ] **T113 — Controlled activation:** audit active packages, migrate/filter/attest findings, back up configuration, and prove violating packages cannot activate.
- [ ] **T114 — Stress verification:** run deterministic concurrency, cancellation, timeout, create/tool races, reload/drain, dependency, force-kill, file-lock, and janitor tests; assert zero owned-process/session/timer/listener residue.
- [ ] **T115 — Documentation and review packet:** finish API, security, operations, migration, rollback, portability, CI, and developer-review documentation.
- [ ] **T116 — Public/live verification:** blocked until separate authorization for remotes, forks, push, and paid smoke tests.
- [ ] **T117 — Final reconciliation:** reconcile commitments with behavior, complete the evidence matrix, and request explicit developer acceptance without claiming it early.

## T107 definition of done

T107 is complete only when all of the following are demonstrated:

- Service V2 constructs and exclusively owns one `AgentJobSupervisorCore` and one `AgentWorkerClient` lifecycle domain.
- Caller, session, and connection aborts cancel the correct queued/running jobs idempotently.
- Reload and shutdown stop admission, cancel queued work, drain running work to a configured deadline, escalate remaining Workers, release subscriptions/timers, and unregister discovery only after cleanup.
- Every terminal path emits one redacted correlated audit record with queue, attempt, cancellation/escalation, process exit, deletion, release, and cleanup status.
- Typed inspection exposes aggregate status, individual jobs, owner/dependency trees, audit records, cleanup degradation, and janitor results without private payloads or raw paths.
- Pi commands and lightweight status use the typed inspection boundary rather than reaching into mutable Supervisor internals.
- Focused service lifecycle tests pass for success, failure, caller cancellation, session/connection teardown, reload, drain timeout, forced exit, cleanup failure, janitor recovery, and listener/timer disposal.
- Full package checks remain green and a successful teardown leaves no new Worker process, attempt root, active job, timer, or listener.

## T107 pushed handoff snapshot — 2026-07-14

### Implemented in the current slice

- Added a long-lived V2 host with one service-owned `AgentJobSupervisorCore`, `AgentWorkerClient`, cleanup manager, registry, and discovery lifetime.
- Added supervised Router control-plane judgment and static fallback only after the failed judge Worker cleanup barrier.
- Added run/stream/scoped Agent APIs, caller signal enforcement, session/connection owner-release binding, subtree cancellation, stop-admission, bounded drain, reload/shutdown ordering, and discovery preservation after drain timeout.
- Added real Worker success, caller cancellation, forced Windows process-tree escalation, reload drain, cleanup-before-fallback, cleanup failure, startup/manual janitor, and recovery paths.
- Added redacted terminal job audit/status topics, typed jobs/job/tree/audit/janitor/Doctor inspection, Pi commands, V2 setup/migration, and the lightweight active/queued/degraded indicator.
- Updated package metadata to advertise service contract V2 while retaining V1 discovery compatibility during consumer migration.

### Verification completed before the urgent push

- `npm run lint` passed across 84 files.
- `npx tsc --noEmit` passed.
- The focused service/extension/cleanup test run passed 29 unaffected tests; its only failure was an incorrect new assertion about absent optional properties, which was corrected and then `tests/supervisor-registry.test.ts` passed 2/2.
- Earlier focused T107 runs passed service lifecycle, real child Worker, extension, service discovery, cleanup, forced-exit, and drain suites.
- No paid provider test, merge, publication, or `main` mutation was performed.

### At the pushed snapshot, still incomplete

The following handoff items were open at commit `4eb48b2`; they are superseded by the completion evidence below.

- Re-run the exact combined focused suite after checkout on the new machine, then run full `npm run check`, `npm audit --audit-level=high`, project LSP/Lens, `git diff --check`, and process/temp-root/listener/timer residue checks.
- Review/refactor the new V2 orchestration hotspots reported by Lens (`AgentRouterServiceDomainV2`, V2 controller, and extension command handler); current findings are warnings, not verified blockers.
- Reconcile any failed full-gate evidence, finish T107 coverage/evidence, and only then mark T107 complete. Do not begin T108 first.

## T107 completion evidence — 2026-07-14

- Restored and verified branch HEAD `4eb48b2ec3550b6483a03aa3aac95f11cc9773c5` before making the final T107-only slice.
- Corrected the stale V2 service type-guard fixture so it covers every current inspection, owner-release, janitor, Doctor, and drain capability/method.
- Split Worker admission request construction, successful finalization, and failure cleanup into bounded methods without changing the cleanup barrier; split V2 controller initialization, facade construction, and discovery subscription; and split command parsing, operations, renderers, and subscriptions out of the extension entrypoint.
- Added command-level coverage for service, jobs, job, tree, audit, janitor, static Doctor, drain, status refresh, and discovery disposal through the typed V2 boundary.
- Focused T107 gate: 7 files / 35 tests passed, including real Worker success, failed-judge cleanup-before-fallback, caller cancellation, forced Windows process-tree exit, reload drain, cleanup degradation/recovery, service lifecycle, extension operations, and contracts.
- Exact `npm run check` under Node `v24.14.1` exited successfully with 21 files / 129 tests; TypeScript passed.
- This machine's transparent source-file protection layer presents ciphertext to native Biome/Lens file reads under `C:\PiWorkbench`, producing `internalError/io: stream did not contain valid UTF-8` even though Node, Git, PowerShell, and LSP read valid UTF-8. To obtain real lint evidence instead of trusting that false-green native stage, all 84 tracked TypeScript/JSON files were passed from Node to Biome through `--stdin-file-path`: 84/84 passed with zero diagnostics and zero formatting or safe-fix differences.
- Project LSP reported zero diagnostics in all six changed TypeScript files. The former admission, V2 controller-constructor, extension command-handler, and extension-entrypoint complexity findings were removed; the remaining host size/import/fan-out findings were reviewed as architectural boundaries rather than correctness blockers.
- `npm audit --audit-level=high`: 0 vulnerabilities. `git diff --check`: clean.
- Post-gate residue inspection found no `node.exe` running `agent-worker.mjs` and no Router attempt, quarantine, service-E2E, or Worker temp root. The full suite also verifies zero pending Supervisor timer and discovery-listener disposal.
- No paid Doctor probe, merge, publication, push, or `main` mutation was performed.

## T108 completion evidence — 2026-07-14

- Added strict `PiAgentRouterComplianceV1` schemas and public compliance APIs for the four classifications, exact source bindings, per-file SHA-256 evidence, scanner findings, time-bounded reviewer/tool evidence, and file-specific provider-native exemptions.
- Active inventory now uses Pi's own `SettingsManager` and `DefaultPackageManager` to honor user/project package precedence, project trust, package extension filters, top-level/auto extensions, and directory entry-point fallback without installing or mutating missing sources.
- Each admitted source is bound to configured source and scope, resolved path, package version, Git/content revision, active extension entries and filters, relevant transitive source/package metadata hashes, scanner rule version, and the relevant settings hash. Global source file/byte limits fail closed.
- Added comment-aware ESM/CommonJS/dynamic source rules for direct Pi AgentSession, Agent-core, and `complete`/`completeSimple`/`streamSimple` dispatch. Direct managed dispatch is allowed only for the actual Router source; clients and provider exemptions cannot waive it.
- Unknown, removed, hash/version/revision/filter-drifted, expired, malformed, duplicate, and overbroad evidence blocks admission. A managed activation callback is never invoked after a failed gate.
- Service V2 now verifies compliance before constructing its Supervisor domain. Failure exposes `compliance-degraded` configuration and Supervisor state, blocks all managed work before Worker admission, keeps discovery/inspection/Doctor available, and reports exact last-compliant-settings restoration and re-audit guidance in API errors and the TUI.
- Deterministic fixtures cover safe package admission, Router-client and Router-internal classifications, package and directory extension resolution, transitive hashes, source limits, source/filter drift, unknown packages, direct Agent/completion calls, exact/disallowed/overbroad provider exemptions, expiration, managed activation refusal, service fail-closed behavior, and degraded TUI remediation.
- Exact `npm run check` under Node `v24.14.1` completed TypeScript and 22 test files / 138 tests successfully. Native Biome still emits the known protected-source UTF-8 internal errors, so all 92 tracked/untracked Biome-managed TypeScript/JSON files were independently passed from Node through `check --write --stdin-file-path`; 92/92 exited cleanly with byte-identical output and no stderr.
- Changed-source LSP diagnostics are clean. `npm audit --audit-level=high` reports 0 vulnerabilities, `git diff --check` is clean, Node confirms every changed file is valid UTF-8, and the full run left no Router Worker process or Router attempt/quarantine/test temp root.
- T108 does not claim that the real active package set is already audited or activated; that controlled backup, attestation, and cutover remains T113. No human acceptance, paid probe, merge, publication, push, remote mutation, or `main` mutation is claimed.

## T109 completion evidence — 2026-07-15

- Created `work/migrate-pi-sessions-to-supervisor-v2` from clean `pi-sessions` main `846cfb8` and preserved the completed `route-session-ask-through-agent-router` Change as read-only V1 history.
- Added a strict durable `migrate-pi-sessions-to-supervisor-v2` Change and Standard execution permit, then implemented the migration sequentially through local `pi-sessions` commit `82a7af7c4d1a5e66501ed93f3b5d74861da7c967` (`feat: migrate session workloads to Supervisor V2`).
- Added one shared configured Service V2 consumer boundary for cached discovery, opaque hashed session owners, validated process-isolated/ephemeral job descriptors, finite caller/session signals, private Pi tool capability adaptation, streamed terminal cleanup gating, typed failures, and compatible redacted ask route evidence.
- `session_ask` now submits a V2 `full-agent` job with private `read`/`grep`/`find`/`ls`, `session_search`, `session_read`, and `provide_results` capabilities. It preserves target/navigation/result/rendering/cancellation behavior while removing Service V1 execution, direct `runSessionAskAgent`, and `createLegacySessionAskExtension`.
- Handoff extraction now submits a V2 `full-agent` job with private read-only workspace capabilities and `create_handoff_context`; foreground model/thinking no longer selects extraction, and structured capture/draft/command/cancellation behavior remains covered.
- Manual, periodic, and bulk auto-title now submit V2 `completion` jobs. Router config is target authority; title prompts, normalization, error/empty/deadline behavior, session-epoch/state/UI behavior, bulk execution, and session-shutdown cancellation remain covered. Legacy model settings remain readable but non-authoritative.
- Package metadata advertises Service contract V2 and all three managed workloads. Operations, upstream-maintenance, design supersession, developer, and review docs now describe Supervisor ownership, private payload boundaries, deferred T113 activation, and package/Git/settings rollback rather than an executable bypass.
- The Router compliance scanner reports zero direct Pi Agent/completion findings across every `pi-sessions` extension source. No direct AgentSession, direct completion, Service V1 require, local Router runtime, or executable legacy ask fallback remains.
- Focused shared/ask/handoff/title/compliance gate passed 5 files / 31 tests. Exact Node `v24.14.1` `npm run check` completed TypeScript and 29 files / 177 tests. Vitest timeout was raised from 20 to 40 seconds after protected-source parallel imports twice crossed the former limit; the exact gate then passed.
- Native Biome/Lens still reports the known protected-source UTF-8 internal error, while Node-fed Biome verified 102/102 tracked/untracked managed files as valid UTF-8 with clean byte-identical output. LSP reported no diagnostics but timed out confirming 50 of 97 protected files; full Node 24 TypeScript is clean.
- `npm audit --audit-level=high` reports 0 vulnerabilities; strict OpenSpec and `git diff --check` pass; no `agent-worker.mjs` process or Router attempt/quarantine root remained.
- T109 did not mutate active settings, Router configuration, attestations, installed npm files, remotes, or `main`. Real package audit/backup/attestation/cutover remains T113. No paid probe or human acceptance is claimed.

## T110 completion evidence — 2026-07-15

- Created, selected, strict-validated, and sequentially checkpointed the focused `add-supervised-session-summary-hooks` Change under a Standard permit while preserving the historical global Supervisor Change read-only.
- Local commit `9b09956d95724491434aadad82ecc9593511776d` (`feat: add supervised session summary hooks`) adds the verified implementation, deterministic tests, focused API/operations/privacy/rollback documentation, and durable T110 evidence.
- Added private `session-compaction` and `session-tree-summary` Worker capsules while retaining public `jobClass: "completion"`. JSON-safe file-operation arrays are reconstructed as Sets only in the selected child Worker.
- The selected Worker resolves Router-owned model/auth and reuses Pi's exported `compact()` / `generateBranchSummary()` algorithms, preserving prior-summary updates, custom instructions, real split-turn two-call merging, first-kept/tokens/file details, selected-model branch budgeting, preamble, and no-content behavior.
- Router now registers exactly one `session_before_compact` and one `session_before_tree` handler. Compaction covers manual/threshold/overflow; tree submits no work when summary is not requested or entries are empty and never overrides Pi target/label/navigation state.
- Summary descriptors use opaque random IDs, hashed session owners, aggregate-only tokens/bytes/items, bound owner signals, finite deadlines, process isolation, ephemeral retention, and no dependencies/capabilities. Private messages/entries/IDs/instructions/paths remain in selected-attempt payloads and are absent from descriptor/audit evidence.
- Every service/status/cleanup/output/abort failure returns explicit hook cancellation plus a generic sanitized notice rather than throwing into Pi's swallowed-handler foreground fallback. A real hanging completion-class Worker cancellation proved no late output, confirmed process exit/cleanup, and deleted attempt roots.
- `pi-context-resilience` centrally calls `ctx.compact()` and registers no competing summary hook. `pi-repo-workflow` has a provider-neutral ledger hook, so T113 activation must order Router before workflow: custom workflow output may override Router, while workflow native fallback retains the supervised result. No workflow source was modified.
- Focused summary/extension/Worker/compliance gate passed 5 files / 55 tests. Exact Node `v24.14.1` `npm run check` completed TypeScript and 23 files / 163 tests.
- Native Biome/Lens reported the known protected-source UTF-8 internal error. Node-fed Biome independently verified all 94 managed files as valid UTF-8 with clean byte-identical output. Primary LSP reported no diagnostics but timed out confirming all nine protected changed files; clean full TypeScript is the blocking type evidence.
- `npm audit --audit-level=high` reports 0 vulnerabilities; strict OpenSpec, `git diff --check`, changed-file UTF-8, TypeScript-AST dispatch/privacy/trigger scans, and process/temp residue gates pass. No `agent-worker.mjs` process or T110 temp root remained.
- T110 did not mutate active settings, package order, Router configuration, attestations, installed npm files, remotes, or `main`. T113 owns effective package ordering and cutover. No paid probe or human acceptance is claimed.

## T111 completion evidence — 2026-07-15

- Continued official `pi-hermes-memory` upstream history from tag `v0.7.23` / `fe7e7e3e87736465f203b358764c5167d2ccee47`; documented the separate private npm baseline `0de5a9f4148ba24fc1687a206cb9e9d5b654ff62` and projection customization `8d49eac3e1c25556e0a8e5f4e6dfed01ba3dca7c` without grafting private history or data.
- Local Hermes implementation commit `fc8b4a39325d1ab01a39a9691c9a505bff0d04ae` (`feat: migrate Hermes maintenance to Supervisor V2`) ports the bounded session-search projection and migrates background review, flush, correction-save, and automatic/manual consolidation to one shared Service V2 boundary.
- Every managed workload uses finite process-isolated Router jobs, opaque session-hashed owners, private selected-attempt payloads, structured host-side application only after terminal cleanup-gated success, and owner/session cancellation with no late writes. Background review alone may request fixed-purpose finite service ownership after admission; unavailable or denied transfer cancels and drains fail closed.
- Removed the executable child-`pi -p` module and all direct completion fallback. Package-wide Router compliance tests scan every Hermes source file and prove each model-backed maintenance handler reaches the shared V2 boundary.
- The source-only Git fork is `private`, requires Node 24-25, pins Router source commit `1a490379cc4d859b93511bada4cf53ecec05586b`, removes npm publication, uses SHA-pinned read-only CI, and documents provenance, upstream sync, activation order, privacy/security, rollback, and the T113/T116 boundaries.
- Exact Node `v24.14.1` `npm run verify` passed TypeScript, strict OpenSpec, the compliance and real Worker integration gates, and all 39 test files. The real Worker test covers ordinary session ownership plus successful finite transfer followed by former-owner abort and confirms process exit, cleanup, attempt-root removal, and redacted public audit.
- Node-hosted Biome WASM verified 90 managed files; fatal UTF-8 decoding verified 133 tracked text files. Both all-dependency and production audits report zero vulnerabilities, `git diff --check` is clean, and no Worker process, attempt root, quarantine, private memory/database, credential, or host-specific path residue remains.
- A post-commit clean sibling clone checked out exact Hermes commit `fc8b4a39325d1ab01a39a9691c9a505bff0d04ae` with Router `1a490379cc4d859b93511bada4cf53ecec05586b`; `npm ci`, full verify, audits, UTF-8, clean-status, and residue gates all passed.
- Active settings remain on immutable V1 Router/Sessions worktrees and the known-working private Hermes package. No active cutover, public push, npm publication, paid Provider request, or human acceptance is claimed; those remain T113, T116, and unified T117 work respectively.

## Known observations

- A pre-fix Vitest 5-second parent timeout created separately identified sandbox-owned diagnostic residue before the final T106 run. Windows denied this session permission to terminate it. It is not evidence from the successful run and must not be targeted without exact ownership proof.
- T106 Worker-layer behavior remains verified. T107 is now complete after the new-machine full gate, residue check, typed command coverage, and bounded complexity refactor.
- The Router and repository-workflow packages remain separate; this continuation does not modify `pi-repo-workflow`.
- T113 must place Router before `pi-repo-workflow` and reject any additional unreviewed summary hook so workflow custom-ledger override and supervised native fallback compose deterministically.

## Next exact action

T111 is complete locally and remains inactive pending the controlled T113 cutover. Begin T112 in one isolated `pi-web-access` development lane: establish exact v0.13.0 provenance, inventory provider-native exemptions versus Pi-model summaries, create a strict durable Change, and migrate only Pi-model summary drafts to Service V2 before any activation or public work.
