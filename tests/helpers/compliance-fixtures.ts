import type { ComplianceAdmissionResult } from "../../src/compliance/index.js";

export function compliantAdmission(
  attestationPath = "C:/agent/agent-router-admission.json",
): ComplianceAdmissionResult {
  return {
    ok: true,
    state: "compliant",
    checkedAt: "2026-07-14T12:00:00.000Z",
    attestationPath,
    settingsHash: "a".repeat(64),
    activeSourceCount: 1,
    diagnostics: [],
    remediation: "Re-audit and reload Pi.",
  };
}

export function degradedAdmission(code = "compliance_source_unknown"): ComplianceAdmissionResult {
  return {
    ok: false,
    state: "degraded",
    checkedAt: "2026-07-14T12:00:00.000Z",
    attestationPath: "C:/agent/agent-router-admission.json",
    settingsHash: "b".repeat(64),
    activeSourceCount: 2,
    diagnostics: [
      {
        code,
        severity: "error",
        message: "An active package is absent from the exact-source attestation.",
      },
    ],
    remediation:
      "Restore C:/agent/settings.json.last-compliant.bak, re-audit the active source, and reload Pi.",
  };
}
