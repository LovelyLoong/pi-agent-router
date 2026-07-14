import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Value } from "typebox/value";
import type { ComplianceConfig } from "../config/schema.js";
import type { RouterDiagnostic } from "../contracts/diagnostics.js";
import type { ActiveComplianceInventory } from "./inventory.js";
import {
  COMPLIANCE_ATTESTATION_SCHEMA,
  type ComplianceExemption,
  type ComplianceReview,
  type ComplianceSourceAttestation,
  type ComplianceSourceBinding,
  type PiAgentRouterComplianceV1,
  PiAgentRouterComplianceV1Schema,
} from "./schema.js";

export interface ComplianceSourceReviewInput {
  classification: ComplianceSourceAttestation["classification"];
  review: ComplianceReview;
  exemptions?: ComplianceExemption[] | undefined;
}

export interface CreateComplianceAttestationOptions {
  inventory: ActiveComplianceInventory;
  reviews:
    | ReadonlyMap<string, ComplianceSourceReviewInput>
    | Record<string, ComplianceSourceReviewInput>;
  generatedAt?: string | undefined;
}

export interface VerifyComplianceAttestationOptions {
  inventory: ActiveComplianceInventory;
  attestation: unknown;
  compliance: ComplianceConfig;
  now?: Date | undefined;
  routerSourceRoots?: string[] | undefined;
}

export interface ComplianceAttestationVerification {
  ok: boolean;
  attestation?: PiAgentRouterComplianceV1 | undefined;
  diagnostics: RouterDiagnostic[];
}

function diagnostic(code: string, message: string, path?: string): RouterDiagnostic {
  return { code, severity: "error", message, ...(path ? { path } : {}) };
}

function reviewFor(
  reviews: CreateComplianceAttestationOptions["reviews"],
  sourceId: string,
): ComplianceSourceReviewInput | undefined {
  const map = reviews as ReadonlyMap<string, ComplianceSourceReviewInput>;
  if (typeof map.get === "function") return map.get(sourceId);
  return (reviews as Record<string, ComplianceSourceReviewInput>)[sourceId];
}

export function createComplianceAttestation(
  options: CreateComplianceAttestationOptions,
): PiAgentRouterComplianceV1 {
  const sources = options.inventory.sources.map((source) => {
    const review = reviewFor(options.reviews, source.sourceId);
    if (!review) {
      throw new Error(`Compliance review is missing for active source '${source.source}'.`);
    }
    return {
      ...source,
      classification: review.classification,
      review: {
        ...review.review,
        tools: [...review.review.tools],
        evidence: [...review.review.evidence],
      },
      exemptions: (review.exemptions ?? []).map((exemption) => ({ ...exemption })),
    };
  });
  return {
    schema: COMPLIANCE_ATTESTATION_SCHEMA,
    ruleVersion: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    settings: { ...options.inventory.settings },
    sources,
  };
}

function normalizedPath(path: string): string {
  const normalized = resolve(path);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function defaultRouterRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, canonicalize(child)]),
  );
}

function compareJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function sourceBinding(attestation: ComplianceSourceAttestation) {
  const {
    classification: _classification,
    review: _review,
    exemptions: _exemptions,
    ...binding
  } = attestation;
  return binding;
}

function validateReview(
  source: ComplianceSourceAttestation,
  now: Date,
  path: string,
): RouterDiagnostic[] {
  const diagnostics: RouterDiagnostic[] = [];
  const reviewedAt = Date.parse(source.review.reviewedAt);
  const validUntil = Date.parse(source.review.validUntil);
  if (!Number.isFinite(reviewedAt) || !Number.isFinite(validUntil) || validUntil <= reviewedAt) {
    diagnostics.push(
      diagnostic(
        "compliance_review_window_invalid",
        `Compliance review timestamps for '${source.source}' are invalid.`,
        `${path}/review`,
      ),
    );
  } else if (validUntil <= now.getTime()) {
    diagnostics.push(
      diagnostic(
        "compliance_attestation_expired",
        `Compliance review for '${source.source}' expired at ${source.review.validUntil}. Re-audit the exact active source.`,
        `${path}/review/validUntil`,
      ),
    );
  } else if (reviewedAt > now.getTime() + 300_000) {
    diagnostics.push(
      diagnostic(
        "compliance_review_time_invalid",
        `Compliance review for '${source.source}' is dated in the future.`,
        `${path}/review/reviewedAt`,
      ),
    );
  }
  return diagnostics;
}

function validateExemptions(
  source: ComplianceSourceAttestation,
  compliance: ComplianceConfig,
  path: string,
): RouterDiagnostic[] {
  const diagnostics: RouterDiagnostic[] = [];
  if (source.classification !== "external-provider-exempt" && source.exemptions.length > 0) {
    diagnostics.push(
      diagnostic(
        "compliance_exemption_overbroad",
        `Source '${source.source}' declares exemptions without the external-provider-exempt classification.`,
        `${path}/exemptions`,
      ),
    );
    return diagnostics;
  }
  if (source.classification === "external-provider-exempt" && source.exemptions.length === 0) {
    diagnostics.push(
      diagnostic(
        "compliance_exemption_missing",
        `External-provider source '${source.source}' requires at least one exact file exemption.`,
        `${path}/exemptions`,
      ),
    );
  }
  const files = new Set(source.files.map((file) => file.path));
  const allowed = new Set(compliance.allowedExternalProviderExemptions);
  const seen = new Set<string>();
  for (const [index, exemption] of source.exemptions.entries()) {
    const exemptionPath = `${path}/exemptions/${index}`;
    const key = `${exemption.type}:${exemption.file}`;
    if (seen.has(key)) {
      diagnostics.push(
        diagnostic(
          "compliance_exemption_duplicate",
          `Exemption '${key}' is duplicated for '${source.source}'.`,
          exemptionPath,
        ),
      );
    }
    seen.add(key);
    if (!allowed.has(exemption.type)) {
      diagnostics.push(
        diagnostic(
          "compliance_exemption_not_allowed",
          `Exemption '${exemption.type}' is not enabled by Router compliance configuration.`,
          `${exemptionPath}/type`,
        ),
      );
    }
    if (/[*?{}[\]]/.test(exemption.file) || !files.has(exemption.file)) {
      diagnostics.push(
        diagnostic(
          "compliance_exemption_overbroad",
          `Exemption for '${source.source}' must name one hashed relevant file, not a glob or unknown path.`,
          `${exemptionPath}/file`,
        ),
      );
    }
  }
  return diagnostics;
}

function validateSourcePolicy(
  source: ComplianceSourceAttestation,
  compliance: ComplianceConfig,
  routerRoots: Set<string>,
  now: Date,
  path: string,
): RouterDiagnostic[] {
  const diagnostics = [
    ...validateReview(source, now, path),
    ...validateExemptions(source, compliance, path),
  ];
  if (
    source.classification === "router-internal" &&
    !routerRoots.has(normalizedPath(source.resolvedPath))
  ) {
    diagnostics.push(
      diagnostic(
        "compliance_router_internal_scope_invalid",
        `Only the configured pi-agent-router source may be classified router-internal; '${source.source}' resolves elsewhere.`,
        `${path}/classification`,
      ),
    );
  }
  if (source.findings.length > 0 && source.classification !== "router-internal") {
    const apis = [...new Set(source.findings.map((finding) => finding.api))].join(", ");
    diagnostics.push(
      diagnostic(
        "compliance_unmanaged_dispatch",
        `Active source '${source.source}' directly uses managed Pi Agent/completion APIs (${apis}). Migrate it to Router service V2, fork it, or disable the feature before activation.`,
        `${path}/findings`,
      ),
    );
  }
  return diagnostics;
}

type IndexedAttestationSource = { source: ComplianceSourceAttestation; index: number };

function parseAttestation(value: unknown): {
  attestation?: PiAgentRouterComplianceV1;
  diagnostics: RouterDiagnostic[];
} {
  if (Value.Check(PiAgentRouterComplianceV1Schema, value)) {
    return { attestation: value as PiAgentRouterComplianceV1, diagnostics: [] };
  }
  const first = [...Value.Errors(PiAgentRouterComplianceV1Schema, value)][0];
  return {
    diagnostics: [
      diagnostic(
        "compliance_attestation_invalid",
        `Compliance attestation is not valid ${COMPLIANCE_ATTESTATION_SCHEMA}: ${first?.message ?? "schema mismatch"}.`,
        first?.instancePath,
      ),
    ],
  };
}

function validateAttestationHeader(
  attestation: PiAgentRouterComplianceV1,
  options: VerifyComplianceAttestationOptions,
): RouterDiagnostic[] {
  const diagnostics: RouterDiagnostic[] = [];
  if (attestation.ruleVersion !== options.compliance.ruleVersion) {
    diagnostics.push(
      diagnostic(
        "compliance_rule_version_stale",
        `Attestation rule version ${attestation.ruleVersion} does not match configured version ${options.compliance.ruleVersion}.`,
        "/ruleVersion",
      ),
    );
  }
  if (!Number.isFinite(Date.parse(attestation.generatedAt))) {
    diagnostics.push(
      diagnostic(
        "compliance_attestation_time_invalid",
        "Compliance attestation generatedAt must be an ISO-compatible timestamp.",
        "/generatedAt",
      ),
    );
  }
  if (!compareJson(attestation.settings, options.inventory.settings)) {
    diagnostics.push(
      diagnostic(
        "compliance_settings_drift",
        "Active package or extension settings differ from the attested settings/filter binding.",
        "/settings",
      ),
    );
  }
  return diagnostics;
}

function indexAttestedSources(
  sources: ComplianceSourceAttestation[],
  diagnostics: RouterDiagnostic[],
): Map<string, IndexedAttestationSource> {
  const indexed = new Map<string, IndexedAttestationSource>();
  for (const [index, source] of sources.entries()) {
    if (!indexed.has(source.sourceId)) indexed.set(source.sourceId, { source, index });
    else {
      diagnostics.push(
        diagnostic(
          "compliance_attestation_duplicate_source",
          `Attestation source '${source.sourceId}' is duplicated.`,
          `/sources/${index}/sourceId`,
        ),
      );
    }
  }
  return indexed;
}

function validateActiveSource(
  active: ComplianceSourceBinding,
  attested: IndexedAttestationSource | undefined,
  options: VerifyComplianceAttestationOptions,
  routerRoots: Set<string>,
): RouterDiagnostic[] {
  if (!attested) {
    return [
      diagnostic(
        "compliance_source_unknown",
        `Active source '${active.source}' is absent from the compliance attestation. Remove it or audit this exact source before managed activation.`,
        active.resolvedPath,
      ),
    ];
  }
  const sourcePath = `/sources/${attested.index}`;
  if (!compareJson(sourceBinding(attested.source), active)) {
    return [
      diagnostic(
        "compliance_attestation_stale",
        `Source, version/revision, relevant file hash, finding, or active extension filter drifted for '${active.source}'. Re-audit before activation.`,
        sourcePath,
      ),
    ];
  }
  return validateSourcePolicy(
    attested.source,
    options.compliance,
    routerRoots,
    options.now ?? new Date(),
    sourcePath,
  );
}

function validateRemovedSources(
  indexed: Map<string, IndexedAttestationSource>,
  activeIds: Set<string>,
): RouterDiagnostic[] {
  const diagnostics: RouterDiagnostic[] = [];
  for (const [sourceId, { source, index }] of indexed) {
    if (activeIds.has(sourceId)) continue;
    diagnostics.push(
      diagnostic(
        "compliance_attestation_stale",
        `Attested source '${source.source}' is no longer active; regenerate the exact-source lock.`,
        `/sources/${index}`,
      ),
    );
  }
  return diagnostics;
}

export function verifyComplianceAttestation(
  options: VerifyComplianceAttestationOptions,
): ComplianceAttestationVerification {
  const parsed = parseAttestation(options.attestation);
  if (!parsed.attestation) return { ok: false, diagnostics: parsed.diagnostics };
  const diagnostics = validateAttestationHeader(parsed.attestation, options);
  const indexed = indexAttestedSources(parsed.attestation.sources, diagnostics);
  const routerRoots = new Set(
    (options.routerSourceRoots ?? [defaultRouterRoot()]).map(normalizedPath),
  );
  for (const active of options.inventory.sources) {
    diagnostics.push(
      ...validateActiveSource(active, indexed.get(active.sourceId), options, routerRoots),
    );
  }
  const activeIds = new Set(options.inventory.sources.map((source) => source.sourceId));
  diagnostics.push(...validateRemovedSources(indexed, activeIds));
  return {
    ok: diagnostics.length === 0,
    attestation: parsed.attestation,
    diagnostics,
  };
}
