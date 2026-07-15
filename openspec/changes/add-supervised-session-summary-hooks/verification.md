<!-- checkpoint-id: 18f4b9f8-014f-46b1-b0a4-e9f2ef6bf756 -->
# Verification Ledger

Allowed statuses: `unverified`, `passed`, `failed`, `blocked`, `deferred`.
Only `passed` counts as complete. Every `passed` row requires concrete evidence.

| Criterion | Status | Evidence | Verified At |
| --- | --- | --- | --- |
| AC-001 | passed | Router extension registers exactly one session_before_compact and one session_before_tree handler; Node TypeScript AST scan finds zero direct Pi completion/Agent calls or ctx.model access in extension/service source; every requested model-backed path submits completion-class Service V2 work, while no-summary tree navigation submits none; focused 55 and full 163 tests pass. | 2026-07-15T07:29:14.794Z |
| AC-002 | passed | Pi compact() runs inside the selected real Worker with previous-summary/custom/split-turn/file-operation semantics; manual/threshold/overflow hook tests validate exact firstKeptEntryId/tokens/details after successful cleanup; Node 24 TypeScript and focused 4-file/36-test plus four-file byte-identical Biome gates pass. | 2026-07-15T06:56:51.999Z |
| AC-003 | passed | Requested branch entries execute through Pi generateBranchSummary in a selected real Worker with project-aware reserve tokens, custom/replace instructions, compatible preamble/file details/no-content behavior, and cleanup; fake-service tests preserve target/label state, submit no work when summary is not requested or entries are empty, keep descriptors private, and cancel every failure; Node 24 TypeScript and focused 4-file/46-test plus byte-identical Biome gates pass. | 2026-07-15T07:16:09.422Z |
| AC-004 | passed | Compaction/tree fake-service tests validate descriptor schemas, hashed owners and aggregate-only task metadata while private messages/entries/paths/IDs/instructions remain only in execution capsules; real Service V2 audit excludes private compaction sentinel/path; package tests and static scan pass. | 2026-07-15T07:29:14.794Z |
| AC-005 | passed | Every summary descriptor is bound, process-isolated, ephemeral, dependency/capability-free, finite-deadline and carries the hook signal; status/cleanup/malformed/service/abort tests explicitly cancel; real hanging summary Worker cancellation confirms no late output, process exit, cleanup and deleted attempt root; no Worker/temp residue remains. | 2026-07-15T07:29:14.794Z |
| AC-006 | passed | Existing ctx.compact callers traverse Router without source changes; pi-repo-workflow custom hook composition is versioned/documented with Router-before-workflow as a T113 activation gate. Exact Node 24 check passed TypeScript and 23 files/163 tests; focused 5 files/55 tests, 94-file byte-identical Biome stdin, zero audit, strict OpenSpec/diff/UTF-8/static privacy and zero-residue gates pass. README/API/operations/session-summary docs and local commits 9b09956d95724491434aadad82ecc9593511776d plus 9196d3174b2d4e2bc773b8552db9e028b81819f5 make T110 reviewable; human acceptance/remotes/activation remain unclaimed. | 2026-07-15T07:39:33.075Z |

## Verification Notes

- Baseline Router continuation commit: `5d21a9dd0dcb74b11e767db1c9379656545d7dc1`.
- `openspec/changes/add-global-agent-supervisor/` remains read-only historical evidence.
- Pi 0.80.6 resolves foreground auth before manual hook dispatch and requires a current model for summarized tree navigation, but hook-supplied results perform no foreground inference.
- Real active-package audit/backup/attestation/cutover remains T113.
- No paid provider request, push, merge, publication, tag, release, active configuration mutation, `main` mutation, or human acceptance is authorized or claimed.

- 2026-07-15T06:38:28.938Z: checkpoint 022fc15c-60dc-4f08-8318-598a66a98d26 — T001 planning authority verified: the focused T110 Change strict-validates, Pi hook/error-order and selected-Worker feasibility are recorded, and a Standard permit is active with no diagnostics.

- 2026-07-15T06:48:03.198Z: checkpoint 5c042c23-affe-42be-b03f-7bf4bf88354a — T002 verified: serializable private compaction/tree capsules execute Pi-compatible algorithms in selected real Workers; protocol, Service V2 cleanup, privacy, TypeScript, and protected-source Biome gates pass.

- 2026-07-15T06:56:51.999Z: checkpoint 23afb658-13e7-44ab-ba25-f57aac25702f — T003 and AC-002 verified: Router now owns session_before_compact through minimized owner-bound Service V2 jobs, private Pi preparation, exact cleanup-gated invariants, and explicit fail-closed cancellation.

- 2026-07-15T07:16:09.422Z: checkpoint 6c12dd9f-7b34-4efa-bb26-6b6b3b92d95a — T004 and AC-003 verified: Router now owns requested session_before_tree summaries through private selected-Worker execution, Pi-compatible budgeting/output, no-work navigation, cleanup gates, and explicit failure cancellation.

- 2026-07-15T07:29:14.794Z: checkpoint 66a198b7-83d1-4180-a5c4-a6e1a5687eff — T005 verified: both Router summary hooks are Service V2-only, private, owner-bound, deadline/cleanup-gated, fail-closed, caller-compatible, package-regression clean, and leave zero Worker/temp residue.

- 2026-07-15T07:39:33.075Z: checkpoint 18f4b9f8-014f-46b1-b0a4-e9f2ef6bf756 — T110 review-ready: all six tasks and criteria have automated evidence; implementation/docs commit 9b09956 and ledger commit 9196d31 are local only; T113 ordering/activation, remotes, human acceptance, and T111 remain pending.
