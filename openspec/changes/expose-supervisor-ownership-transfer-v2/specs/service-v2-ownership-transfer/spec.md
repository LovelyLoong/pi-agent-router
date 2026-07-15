<!-- markdownlint-disable MD013 -->

# Service V2 Ownership Transfer Specification Delta

## ADDED Requirements

### Requirement: AC-001 Service V2 exposes bounded atomic ownership transfer

Service V2 SHALL expose a feature-detectable ownership-transfer operation for an admitted job whose descriptor uses `service-transfer`. The Supervisor core SHALL remain the authority for configured task-kind, TTL, attempt, deadline, quota, released-owner, state, and one-transfer policy.

#### Scenario: An allowlisted memory review transfers

- **WHEN** a session-owned `memory-review` job is admitted and the consumer requests transfer to a service owner
- **THEN** transfer is atomic, its deadline is bounded by descriptor/configuration TTL, and the typed result records previous owner, service owner, timestamp, and deadline

#### Scenario: Transfer is not authorized

- **WHEN** policy, task kind, state, quota, owner, TTL, or attempt limits reject transfer
- **THEN** Service V2 reports the typed Supervisor admission failure and leaves the original owner signal attached

### Requirement: AC-002 Transfer changes cancellation ownership without weakening cleanup

After successful transfer, aborting the former caller/session SHALL NOT cancel the job. Service-owner release, explicit cancellation, deadline, drain, and shutdown SHALL still cancel it through confirmed Worker exit and cleanup before terminal publication.

#### Scenario: The former session shuts down after transfer

- **WHEN** the original session signal aborts after atomic transfer
- **THEN** the review remains active until completion or a service-owner/deadline/service lifecycle boundary

#### Scenario: The service owner is released

- **WHEN** Service V2 releases the transferred owner while the Worker is active
- **THEN** the job is cancelled, Worker exit and cleanup complete, and no late output is published

### Requirement: AC-003 Transfer evidence is redacted and backward compatible

The additive Service V2 API SHALL preserve consumers that do not use transfer. Terminal audit SHALL identify transfer using owner hashes and bounded timing only; raw owner IDs, reason text, task payloads, prompts, memory data, paths, and model output SHALL NOT enter transfer audit.

#### Scenario: A transferred job reaches terminal state

- **WHEN** Router appends its terminal audit record
- **THEN** the record contains transfer owner hashes, transfer time, and bounded deadline but no raw owner identifiers or private reason/payload content

#### Scenario: A legacy V2 consumer discovers Router

- **WHEN** the consumer uses existing run/stream/inspect methods and never requests transfer
- **THEN** discovery and behavior remain compatible without requiring a new capability tuple
