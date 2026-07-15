<!-- checkpoint-id: d428c46c-5e39-4384-98fd-31c2d6c0b8f4 -->
# Verification Ledger

Allowed statuses: `unverified`, `passed`, `failed`, `blocked`, `deferred`.
Only `passed` counts as complete. Every `passed` row requires concrete evidence.

| Criterion | Status | Evidence | Verified At |
| --- | --- | --- | --- |
| AC-001 | passed | Service V2 transfer delegates to configured atomic core policy; focused and full tests pass. | 2026-07-15T08:58:07.945Z |
| AC-002 | passed | Former-owner detach occurs only after success; service-owner/deadline/drain cancellation remains cleanup-gated. | 2026-07-15T08:58:07.945Z |
| AC-003 | passed | Hash-only transfer audit, caller descriptor immutability, additive consumer compatibility, docs, and final gates pass. | 2026-07-15T08:58:07.945Z |

## Verification Notes

- Baseline: `ac4a493` on `work/add-global-agent-supervisor-continuation`.
- This is a focused Router dependency for global T111; the Hermes companion Change remains separate.
- Human acceptance is deferred to the final unified Supervisor review.

- 2026-07-15T08:27:28.359Z: checkpoint 4d38ada3-ebd2-494f-8ea7-e213bf9c0fa5 — T001 planning authority verified: focused transfer Change strict-validates and Heavy permit 26a80cbd-0650-4f0d-82f7-73ff01e81b55 is active with no diagnostics.

- 2026-07-15T08:33:31.052Z: checkpoint 78472abe-38e3-47ce-84e0-c61906fc606e — T002 verified: Service V2 exposes additive feature-detected ownership transfer and delegates admitted jobs to existing core policy.

- 2026-07-15T08:34:51.254Z: checkpoint 41a149ea-c4c8-4664-9a05-55b72d38848b — T003 verified: successful transfer detaches only the former owner, service-owner lifecycle remains bounded, and terminal transfer audit is redacted.

- 2026-07-15T08:51:59.858Z: checkpoint e959f003-0e5f-46a3-a416-d5b7ca518cf1 — T004 verified: transfer lifecycle/privacy and all stable protected-Windows package gates pass with zero owned residue.

- 2026-07-15T08:58:07.945Z: checkpoint d428c46c-5e39-4384-98fd-31c2d6c0b8f4 — Ownership-transfer dependency review-ready: 5/5 tasks and 3/3 criteria pass; local commit 0b81afe enables sequential Hermes migration.
