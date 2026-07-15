<!-- markdownlint-disable MD013 -->

# Design: Service V2 Ownership Transfer

## Context

`AgentJobSupervisorCore.transferOwnership()` already enforces one-time atomic transfer, task-kind allowlisting, TTL/attempt bounds, owner quota, released-owner state, and shortened deadlines. Service V2 owns the core but does not expose that operation. `ManagedJob` also retains an AbortSignal listener for the submitting owner, so merely changing the core owner would still allow the former owner to cancel the job.

## Goals

- Make configured service transfer usable without exposing Supervisor internals.
- Preserve session ownership until transfer succeeds.
- Keep post-transfer cancellation/cleanup bounded and observable.
- Keep existing V2 consumers source/runtime compatible.

## Decisions

### D-001: Additive feature-detected Service V2 method

Add optional `transferJobOwnership(request)` to `AgentRouterServiceV2`. The running Router implements it; consumers requiring transfer explicitly check for the method and fail closed. It is additive rather than changing the exact V2 capability tuple, avoiding an artificial break for existing consumers that never transfer ownership.

### D-002: Core remains sole policy authority

The Service domain verifies that the job is admitted, calls `AgentJobSupervisorCore.transferOwnership()`, applies the resulting mutation, and returns the transfer record. It does not duplicate task-kind, TTL, attempt, owner-quota, released-owner, or state policy.

### D-003: Detach the former owner only after atomic success

`ManagedJob.removeCallerAbort` is invoked and cleared only after core transfer succeeds. A failed transfer leaves the original signal bound. The pending private request deadline is shortened to the core result deadline; the Supervisor deadline timer still governs an already-starting Worker.

### D-004: Redacted transfer audit

`ManagedJob` retains a private copy of the successful transfer. Terminal audit adds `ownershipTransfer` containing hashes of both owner IDs plus `transferredAt` and `deadlineAt`. It omits the raw IDs and free-form reason. Inspection continues to expose the current typed owner according to existing policy; no private payload enters events.

### D-005: Service-owner release is the post-transfer lifecycle boundary

After transfer, aborting the former session does not cancel the job. `releaseOwner(serviceOwnerId)`, explicit job cancellation, deadline, drain, or shutdown does. All paths still wait for Worker exit and cleanup before terminal publication.

## Test Strategy

- Transfer an admitted hanging job, abort the original owner, prove it remains active, then release the service owner and prove cancellation plus cleanup.
- Reject bound-policy, disallowed-task, duplicate, released-owner, expired, and quota-invalid transfers through core/service tests.
- Verify audit contains only hashed owner evidence and no privacy sentinels/reason text.
- Preserve Service V2 discovery and existing pi-sessions fake-service compatibility.

## Rollback

Revert this focused commit before Hermes activation. No persistent schema or active configuration is changed by this Change.
