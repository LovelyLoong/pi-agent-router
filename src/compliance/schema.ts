import { type Static, Type } from "typebox";
import { COMPLIANCE_RULE_VERSION, EXTERNAL_PROVIDER_EXEMPTION_TYPES } from "../config/schema.js";

export const COMPLIANCE_ATTESTATION_SCHEMA = "PiAgentRouterComplianceV1" as const;
export const COMPLIANCE_CLASSIFICATIONS = [
  "router-internal",
  "router-client",
  "no-pi-ai-dispatch",
  "external-provider-exempt",
] as const;
export const COMPLIANCE_SOURCE_TYPES = ["npm", "git", "local", "auto"] as const;
export const COMPLIANCE_FILTER_MODES = ["default", "include", "delta", "top-level"] as const;
export const COMPLIANCE_RULE_IDS = [
  "pi-agent-session-create",
  "pi-agent-session-constructor",
  "pi-agent-core-constructor",
  "pi-ai-completion",
  "pi-dispatch-dynamic-import",
] as const;

const Sha256Schema = Type.String({ pattern: "^[0-9a-f]{64}$" });
const NonEmptyString = Type.String({ minLength: 1, maxLength: 2_000 });
const RelativeFilePath = Type.String({
  minLength: 1,
  maxLength: 2_000,
  pattern: "^(?![A-Za-z]:)(?![/\\\\])(?!.*(?:^|[/\\\\])\\.\\.(?:[/\\\\]|$)).+$",
});

const ComplianceClassificationSchema = Type.Union([
  Type.Literal("router-internal"),
  Type.Literal("router-client"),
  Type.Literal("no-pi-ai-dispatch"),
  Type.Literal("external-provider-exempt"),
]);
const ComplianceSourceTypeSchema = Type.Union([
  Type.Literal("npm"),
  Type.Literal("git"),
  Type.Literal("local"),
  Type.Literal("auto"),
]);
const ComplianceFilterModeSchema = Type.Union([
  Type.Literal("default"),
  Type.Literal("include"),
  Type.Literal("delta"),
  Type.Literal("top-level"),
]);
const ComplianceRuleIdSchema = Type.Union([
  Type.Literal("pi-agent-session-create"),
  Type.Literal("pi-agent-session-constructor"),
  Type.Literal("pi-agent-core-constructor"),
  Type.Literal("pi-ai-completion"),
  Type.Literal("pi-dispatch-dynamic-import"),
]);
const ExternalProviderExemptionTypeSchema = Type.Union([
  Type.Literal(EXTERNAL_PROVIDER_EXEMPTION_TYPES[0]),
  Type.Literal(EXTERNAL_PROVIDER_EXEMPTION_TYPES[1]),
  Type.Literal(EXTERNAL_PROVIDER_EXEMPTION_TYPES[2]),
  Type.Literal(EXTERNAL_PROVIDER_EXEMPTION_TYPES[3]),
]);

export const ComplianceFileHashSchema = Type.Object(
  {
    path: RelativeFilePath,
    sha256: Sha256Schema,
    bytes: Type.Integer({ minimum: 0, maximum: 1_000_000_000 }),
  },
  { additionalProperties: false },
);

export const ComplianceFindingSchema = Type.Object(
  {
    ruleId: ComplianceRuleIdSchema,
    api: NonEmptyString,
    file: RelativeFilePath,
    line: Type.Integer({ minimum: 1, maximum: 10_000_000 }),
    matchHash: Sha256Schema,
  },
  { additionalProperties: false },
);

export const ComplianceExtensionFilterSchema = Type.Object(
  {
    mode: ComplianceFilterModeSchema,
    patterns: Type.Array(Type.String({ minLength: 1, maxLength: 2_000 }), {
      maxItems: 10_000,
    }),
  },
  { additionalProperties: false },
);

export const ComplianceSettingsBindingSchema = Type.Object(
  {
    hash: Sha256Schema,
    globalPath: NonEmptyString,
    projectPath: NonEmptyString,
    globalBackupPath: NonEmptyString,
    projectBackupPath: NonEmptyString,
    projectTrusted: Type.Boolean(),
  },
  { additionalProperties: false },
);

export const ComplianceSourceBindingSchema = Type.Object(
  {
    sourceId: Sha256Schema,
    source: NonEmptyString,
    scope: Type.Union([Type.Literal("user"), Type.Literal("project")]),
    sourceType: ComplianceSourceTypeSchema,
    resolvedPath: NonEmptyString,
    version: NonEmptyString,
    revision: NonEmptyString,
    extensionFilter: ComplianceExtensionFilterSchema,
    activeExtensions: Type.Array(RelativeFilePath, { minItems: 1, maxItems: 10_000 }),
    files: Type.Array(ComplianceFileHashSchema, { minItems: 1, maxItems: 100_000 }),
    sourceHash: Sha256Schema,
    findings: Type.Array(ComplianceFindingSchema, { maxItems: 100_000 }),
  },
  { additionalProperties: false },
);

export const ComplianceReviewSchema = Type.Object(
  {
    reviewedBy: NonEmptyString,
    reviewedAt: NonEmptyString,
    validUntil: NonEmptyString,
    tools: Type.Array(NonEmptyString, { minItems: 1, maxItems: 100 }),
    evidence: Type.Array(NonEmptyString, { minItems: 1, maxItems: 1_000 }),
  },
  { additionalProperties: false },
);

export const ComplianceExemptionSchema = Type.Object(
  {
    type: ExternalProviderExemptionTypeSchema,
    file: RelativeFilePath,
    purpose: NonEmptyString,
    evidence: NonEmptyString,
  },
  { additionalProperties: false },
);

export const ComplianceSourceAttestationSchema = Type.Object(
  {
    ...ComplianceSourceBindingSchema.properties,
    classification: ComplianceClassificationSchema,
    review: ComplianceReviewSchema,
    exemptions: Type.Array(ComplianceExemptionSchema, { maxItems: 100_000 }),
  },
  { additionalProperties: false },
);

export const PiAgentRouterComplianceV1Schema = Type.Object(
  {
    schema: Type.Literal(COMPLIANCE_ATTESTATION_SCHEMA),
    ruleVersion: Type.Literal(COMPLIANCE_RULE_VERSION),
    generatedAt: NonEmptyString,
    settings: ComplianceSettingsBindingSchema,
    sources: Type.Array(ComplianceSourceAttestationSchema, { maxItems: 100_000 }),
  },
  { additionalProperties: false },
);

export type ComplianceClassification = Static<typeof ComplianceClassificationSchema>;
export type ComplianceSourceType = Static<typeof ComplianceSourceTypeSchema>;
export type ComplianceFileHash = Static<typeof ComplianceFileHashSchema>;
export type ComplianceFinding = Static<typeof ComplianceFindingSchema>;
export type ComplianceExtensionFilter = Static<typeof ComplianceExtensionFilterSchema>;
export type ComplianceSettingsBinding = Static<typeof ComplianceSettingsBindingSchema>;
export type ComplianceSourceBinding = Static<typeof ComplianceSourceBindingSchema>;
export type ComplianceReview = Static<typeof ComplianceReviewSchema>;
export type ComplianceExemption = Static<typeof ComplianceExemptionSchema>;
export type ComplianceSourceAttestation = Static<typeof ComplianceSourceAttestationSchema>;
export type PiAgentRouterComplianceV1 = Static<typeof PiAgentRouterComplianceV1Schema>;
