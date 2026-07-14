import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import type { AgentRouterConfigV2 } from "../config/schema.js";
import type { RouterDiagnostic } from "../contracts/diagnostics.js";
import {
  type ComplianceAttestationVerification,
  verifyComplianceAttestation,
} from "./attestation.js";
import {
  type ActiveComplianceInventory,
  auditActiveComplianceSources,
  ComplianceInventoryError,
} from "./inventory.js";
import type { PiAgentRouterComplianceV1 } from "./schema.js";

export interface VerifyActivePackageComplianceOptions {
  config: AgentRouterConfigV2;
  cwd: string;
  agentDir: string;
  projectTrusted?: boolean | undefined;
  now?: Date | undefined;
  routerSourceRoots?: string[] | undefined;
}

export interface ComplianceAdmissionResult {
  ok: boolean;
  state: "compliant" | "degraded";
  checkedAt: string;
  attestationPath: string;
  settingsHash?: string | undefined;
  activeSourceCount: number;
  diagnostics: RouterDiagnostic[];
  remediation: string;
  inventory?: ActiveComplianceInventory | undefined;
  attestation?: PiAgentRouterComplianceV1 | undefined;
}

export class ComplianceAdmissionError extends Error {
  readonly result: ComplianceAdmissionResult;

  constructor(result: ComplianceAdmissionResult) {
    super(`Managed activation blocked by Router compliance admission. ${result.remediation}`);
    this.name = "ComplianceAdmissionError";
    this.result = result;
  }
}

function errorDiagnostic(code: string, message: string, path?: string): RouterDiagnostic {
  return { code, severity: "error", message, ...(path ? { path } : {}) };
}

export function getComplianceAttestationPath(
  config: AgentRouterConfigV2,
  agentDir: string,
): string {
  return isAbsolute(config.compliance.attestationPath)
    ? resolve(config.compliance.attestationPath)
    : resolve(agentDir, config.compliance.attestationPath);
}

function remediation(cwd: string, agentDir: string, inventory?: ActiveComplianceInventory): string {
  const globalBackup =
    inventory?.settings.globalBackupPath ?? resolve(agentDir, "settings.json.last-compliant.bak");
  const projectBackup =
    inventory?.settings.projectBackupPath ??
    resolve(cwd, ".pi", "settings.json.last-compliant.bak");
  return `Restore the last compliant settings backup (${globalBackup}${
    (inventory?.settings.projectTrusted ?? true) ? `; ${projectBackup}` : ""
  }), or remove/disable the unapproved source; then regenerate the exact-source attestation and reload Pi.`;
}

function resultFromVerification(
  options: VerifyActivePackageComplianceOptions,
  attestationPath: string,
  inventory: ActiveComplianceInventory,
  verification: ComplianceAttestationVerification,
): ComplianceAdmissionResult {
  return {
    ok: verification.ok,
    state: verification.ok ? "compliant" : "degraded",
    checkedAt: (options.now ?? new Date()).toISOString(),
    attestationPath,
    settingsHash: inventory.settings.hash,
    activeSourceCount: inventory.sources.length,
    diagnostics: verification.diagnostics,
    remediation: remediation(options.cwd, options.agentDir, inventory),
    inventory,
    ...(verification.attestation ? { attestation: verification.attestation } : {}),
  };
}

async function auditInventory(
  options: VerifyActivePackageComplianceOptions,
  attestationPath: string,
): Promise<
  | { ok: true; inventory: ActiveComplianceInventory }
  | { ok: false; result: ComplianceAdmissionResult }
> {
  try {
    const inventory = await auditActiveComplianceSources({
      cwd: options.cwd,
      agentDir: options.agentDir,
      compliance: options.config.compliance,
      ...(options.projectTrusted === undefined ? {} : { projectTrusted: options.projectTrusted }),
    });
    return { ok: true, inventory };
  } catch (error) {
    const known = error instanceof ComplianceInventoryError ? error : undefined;
    return {
      ok: false,
      result: {
        ok: false,
        state: "degraded",
        checkedAt: (options.now ?? new Date()).toISOString(),
        attestationPath,
        activeSourceCount: 0,
        diagnostics: [
          errorDiagnostic(
            known?.code ?? "compliance_inventory_failed",
            error instanceof Error ? error.message : "Active compliance inventory failed.",
            known?.path,
          ),
        ],
        remediation: remediation(options.cwd, options.agentDir),
      },
    };
  }
}

function attestationReadFailure(
  options: VerifyActivePackageComplianceOptions,
  attestationPath: string,
  inventory: ActiveComplianceInventory,
  error: unknown,
): ComplianceAdmissionResult {
  const missing =
    error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT";
  return {
    ok: false,
    state: "degraded",
    checkedAt: (options.now ?? new Date()).toISOString(),
    attestationPath,
    settingsHash: inventory.settings.hash,
    activeSourceCount: inventory.sources.length,
    diagnostics: [
      errorDiagnostic(
        missing ? "compliance_attestation_missing" : "compliance_attestation_unreadable",
        missing
          ? `Compliance attestation '${attestationPath}' is missing; managed activation is blocked.`
          : `Compliance attestation '${attestationPath}' cannot be read as JSON.`,
        attestationPath,
      ),
    ],
    remediation: remediation(options.cwd, options.agentDir, inventory),
    inventory,
  };
}

async function loadAttestation(
  options: VerifyActivePackageComplianceOptions,
  attestationPath: string,
  inventory: ActiveComplianceInventory,
): Promise<{ ok: true; attestation: unknown } | { ok: false; result: ComplianceAdmissionResult }> {
  try {
    return { ok: true, attestation: JSON.parse(await readFile(attestationPath, "utf8")) };
  } catch (error) {
    return {
      ok: false,
      result: attestationReadFailure(options, attestationPath, inventory, error),
    };
  }
}

export async function verifyActivePackageCompliance(
  options: VerifyActivePackageComplianceOptions,
): Promise<ComplianceAdmissionResult> {
  const attestationPath = getComplianceAttestationPath(options.config, options.agentDir);
  const audited = await auditInventory(options, attestationPath);
  if (!audited.ok) return audited.result;
  const loaded = await loadAttestation(options, attestationPath, audited.inventory);
  if (!loaded.ok) return loaded.result;
  const verification = verifyComplianceAttestation({
    inventory: audited.inventory,
    attestation: loaded.attestation,
    compliance: options.config.compliance,
    ...(options.now ? { now: options.now } : {}),
    ...(options.routerSourceRoots ? { routerSourceRoots: options.routerSourceRoots } : {}),
  });
  return resultFromVerification(options, attestationPath, audited.inventory, verification);
}

export async function runManagedActivation<TResult>(
  admission: ComplianceAdmissionResult | Promise<ComplianceAdmissionResult>,
  activate: () => Promise<TResult>,
): Promise<TResult> {
  const result = await admission;
  if (!result.ok) throw new ComplianceAdmissionError(result);
  return activate();
}
