<!-- markdownlint-disable MD013 -->

# Change Proposal: Expose Supervisor Ownership Transfer V2

## User Intent

Unblock global Supervisor task T111 by exposing the already implemented bounded atomic ownership-transfer primitive through Service V2. A Hermes background review must begin session-bound, may detach only under the configured `memory-review` allowlist/TTL/attempt budget, must remain cancellable by its service owner, and must publish redacted transfer evidence.

## Why

The Supervisor core validates and performs one-time service ownership transfer, but Service V2 consumers can currently only submit, cancel, inspect, or release owners. A consumer cannot invoke the core transfer without reaching into Router internals. Submitting background work as service-owned from the start would bypass the required session-bound default and would not prove an audited ownership handoff.

## Scope

### In Scope

- Add an additive Service V2 ownership-transfer request/result API.
- Delegate transfer atomically to `AgentJobSupervisorCore.transferOwnership()` after Service V2 admission.
- Detach the original caller/session abort listener only after a successful transfer.
- Preserve configured task-kind, TTL, attempt, deadline, owner-quota, released-owner, and one-transfer enforcement.
- Keep the transferred job cancellable through service-owner release, drain, timeout, and explicit cancellation.
- Add redacted terminal audit evidence using opaque owner hashes and transfer timestamps/deadline, never raw owner IDs or caller reasons.
- Cover allowed, denied, duplicate, caller-abort, service-owner-release, cleanup, inspection, discovery compatibility, and audit behavior.
- Document the consumer contract needed by the maintained Hermes fork.

### Non-Goals

- Migrating Hermes source itself; its companion Change follows this dependency.
- Automatically transferring a job merely because its descriptor permits transfer.
- Allowing arbitrary task kinds, unbounded TTL, repeated transfer, or transfer after cancellation/terminal state.
- Active configuration, attestations, package order, remotes, publication, or paid probes in this focused dependency slice.

## Capabilities

### Modified Capability

- `agent-router-service-v2`: optionally exposes `transferJobOwnership()` while preserving existing V2 consumers that do not use ownership transfer.

## Constraints and Assumptions

- Baseline: Router continuation commit `ac4a493`, Node `v24.14.1`, and the existing Supervisor V2 core/configuration.
- `openspec/changes/add-global-agent-supervisor/` and completed T107-T110 Changes remain historical evidence.
- Transfer is consumer-initiated and succeeds only after the job is synchronously registered by `streamJob()`.
- The original owner signal remains authoritative until the core accepts the transfer.
- Public transfer and audit records contain no raw session owner ID, service owner ID, prompts, memory content, file paths, or model output.

## Impact

- **Code:** additive Service V2 contracts/controller/domain method and redacted audit projection.
- **Tests:** Service V2 lifecycle/contract/discovery tests.
- **Docs:** API and operations ownership-transfer guidance.
- **Consumers:** Hermes can feature-detect the additive method and fail closed when absent.

## Risks

- Detaching caller cancellation before core acceptance could orphan work. Mitigation: detach only after `transferOwnership()` returns successfully.
- A shortened transfer TTL might not reach a Worker capsule already starting. Mitigation: the Supervisor's deadline timer remains authoritative and aborts the Worker; update the pending request deadline for capsules not yet built.
- Raw owner identifiers could leak through audit. Mitigation: publish only hashes plus bounded timestamps/deadline and verify privacy sentinels.
