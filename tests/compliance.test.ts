import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ActiveComplianceInventory,
  auditActiveComplianceSources,
  type ComplianceClassification,
  type ComplianceExemption,
  type ComplianceSourceReviewInput,
  createComplianceAttestation,
  runManagedActivation,
  scanComplianceSource,
  verifyActivePackageCompliance,
  verifyComplianceAttestation,
} from "../src/compliance/index.js";
import { type AgentRouterConfigV2, createStarterRouterConfigV2 } from "../src/config/index.js";

const NOW = new Date("2026-07-14T12:00:00.000Z");
const roots: string[] = [];

interface Fixture {
  root: string;
  cwd: string;
  agentDir: string;
  packageRoot: string;
  settingsPath: string;
  config: AgentRouterConfigV2;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture(source?: string): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "pi-agent-router-compliance-"));
  roots.push(root);
  const cwd = join(root, "project");
  const agentDir = join(root, "agent");
  const packageRoot = join(root, "safe-plugin");
  const extensions = join(packageRoot, "extensions");
  await Promise.all([
    mkdir(join(cwd, ".pi"), { recursive: true }),
    mkdir(agentDir, { recursive: true }),
    mkdir(extensions, { recursive: true }),
  ]);
  await writeFile(
    join(packageRoot, "package.json"),
    `${JSON.stringify(
      {
        name: "safe-plugin",
        version: "1.2.3",
        type: "module",
        pi: { extensions: ["./extensions/index.ts"] },
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(extensions, "index.ts"),
    source ??
      'import { helper } from "./helper.js";\nexport default function safe() { return helper(); }\n',
  );
  await writeFile(join(extensions, "helper.ts"), 'export function helper() { return "safe"; }\n');
  const settingsPath = join(agentDir, "settings.json");
  await writeSettings(settingsPath, packageRoot, ["extensions/index.ts"]);
  const config = createStarterRouterConfigV2();
  config.compliance.attestationPath = "agent-router-admission.json";
  return { root, cwd, agentDir, packageRoot, settingsPath, config };
}

async function writeSettings(
  settingsPath: string,
  packageRoot: string,
  extensions: string[],
  additionalPackages: unknown[] = [],
): Promise<void> {
  await writeFile(
    settingsPath,
    `${JSON.stringify(
      {
        packages: [{ source: packageRoot, extensions }, ...additionalPackages],
      },
      null,
      2,
    )}\n`,
  );
}

function review(
  classification: ComplianceClassification,
  exemptions: ComplianceExemption[] = [],
  validUntil = "2027-07-14T12:00:00.000Z",
): ComplianceSourceReviewInput {
  return {
    classification,
    review: {
      reviewedBy: "fixture-reviewer",
      reviewedAt: "2026-07-14T11:00:00.000Z",
      validUntil,
      tools: ["pi-agent-router-compliance-v1"],
      evidence: ["offline-fixture-review"],
    },
    exemptions,
  };
}

function attestationFor(
  inventory: ActiveComplianceInventory,
  classification: ComplianceClassification = "no-pi-ai-dispatch",
  exemptions: ComplianceExemption[] = [],
  validUntil?: string,
) {
  return createComplianceAttestation({
    inventory,
    generatedAt: NOW.toISOString(),
    reviews: new Map(
      inventory.sources.map((source) => [
        source.sourceId,
        review(classification, exemptions, validUntil),
      ]),
    ),
  });
}

async function audit(input: Fixture): Promise<ActiveComplianceInventory> {
  return auditActiveComplianceSources({
    cwd: input.cwd,
    agentDir: input.agentDir,
    compliance: input.config.compliance,
  });
}

async function persistAttestation(input: Fixture, attestation: unknown): Promise<void> {
  await writeFile(
    join(input.agentDir, input.config.compliance.attestationPath),
    `${JSON.stringify(attestation, null, 2)}\n`,
  );
}

describe("Router package compliance admission", () => {
  it("applies known ESM, namespace, dynamic, and CommonJS dispatch rules without comment matches", () => {
    const scan = scanComplianceSource(
      [
        "// createAgentSession({ fake: true });",
        'import { createAgentSession as create } from "@earendil-works/pi-coding-agent";',
        'import * as ai from "@earendil-works/pi-ai";',
        'const { completeSimple: title } = require("@earendil-works/pi-ai");',
        "create({});",
        "ai.streamSimple({});",
        "title({});",
        'void import("@earendil-works/pi-agent-core");',
      ].join("\n"),
      "extensions/index.ts",
    );
    expect(scan.findings.map((finding) => finding.ruleId)).toEqual([
      "pi-agent-session-create",
      "pi-ai-completion",
      "pi-ai-completion",
      "pi-dispatch-dynamic-import",
    ]);
  });

  it("resolves active package filters and admits an exact safe source attestation", async () => {
    const input = await fixture();
    const missing = await verifyActivePackageCompliance({
      config: input.config,
      cwd: input.cwd,
      agentDir: input.agentDir,
      now: NOW,
    });
    expect(missing).toMatchObject({
      ok: false,
      state: "degraded",
      activeSourceCount: 1,
      diagnostics: [{ code: "compliance_attestation_missing" }],
    });
    expect(missing.remediation).toContain("settings.json.last-compliant.bak");

    const inventory = missing.inventory;
    if (!inventory) throw new Error("Missing active compliance inventory.");
    expect(inventory.sources[0]).toMatchObject({
      source: input.packageRoot,
      sourceType: "local",
      version: "1.2.3",
      extensionFilter: { mode: "include", patterns: ["extensions/index.ts"] },
      activeExtensions: ["extensions/index.ts"],
      findings: [],
    });
    expect(inventory.sources[0]?.files.map((file) => file.path)).toEqual([
      "extensions/helper.ts",
      "extensions/index.ts",
      "package.json",
    ]);
    expect(
      verifyComplianceAttestation({
        inventory,
        attestation: attestationFor(inventory, "router-client"),
        compliance: input.config.compliance,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, diagnostics: [] });

    await persistAttestation(input, attestationFor(inventory));
    await expect(
      verifyActivePackageCompliance({
        config: input.config,
        cwd: input.cwd,
        agentDir: input.agentDir,
        now: NOW,
      }),
    ).resolves.toMatchObject({ ok: true, state: "compliant", activeSourceCount: 1 });
  });

  it("resolves directory fallback entry points and enforces bounded source inventory", async () => {
    const input = await fixture();
    const directoryRoot = join(input.root, "directory-plugin");
    await mkdir(directoryRoot, { recursive: true });
    await writeFile(
      join(directoryRoot, "package.json"),
      `${JSON.stringify({ name: "directory-plugin", version: "2.0.0" })}\n`,
    );
    await writeFile(join(directoryRoot, "index.ts"), "export default function safe() {}\n");
    await writeFile(
      input.settingsPath,
      `${JSON.stringify({ packages: [directoryRoot] }, null, 2)}\n`,
    );

    const inventory = await audit(input);
    expect(inventory.sources[0]).toMatchObject({
      source: directoryRoot,
      extensionFilter: { mode: "default", patterns: [] },
      activeExtensions: ["index.ts"],
    });
    input.config.compliance.maxSourceFiles = 1;
    const bounded = await verifyActivePackageCompliance({
      config: input.config,
      cwd: input.cwd,
      agentDir: input.agentDir,
      now: NOW,
    });
    expect(bounded).toMatchObject({
      ok: false,
      diagnostics: [{ code: "compliance_source_limit_exceeded" }],
    });
  });

  it("invalidates evidence after source, version/hash, or active filter drift", async () => {
    const input = await fixture();
    const original = await audit(input);
    const lock = attestationFor(original);

    await writeFile(
      join(input.packageRoot, "extensions", "helper.ts"),
      'export function helper() { return "changed"; }\n',
    );
    const changedSource = verifyComplianceAttestation({
      inventory: await audit(input),
      attestation: lock,
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(changedSource.diagnostics.map((item) => item.code)).toContain(
      "compliance_attestation_stale",
    );

    await writeFile(
      join(input.packageRoot, "extensions", "helper.ts"),
      'export function helper() { return "safe"; }\n',
    );
    await writeSettings(input.settingsPath, input.packageRoot, ["extensions/*.ts"]);
    const changedFilter = verifyComplianceAttestation({
      inventory: await audit(input),
      attestation: lock,
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(changedFilter.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(["compliance_settings_drift", "compliance_attestation_stale"]),
    );
  });

  it("blocks unknown active sources and never runs a managed activation callback", async () => {
    const input = await fixture();
    const inventory = await audit(input);
    const lock = attestationFor(inventory);
    const secondRoot = join(input.root, "unknown-plugin");
    await mkdir(join(secondRoot, "extensions"), { recursive: true });
    await writeFile(
      join(secondRoot, "package.json"),
      `${JSON.stringify({
        name: "unknown-plugin",
        version: "1.0.0",
        pi: { extensions: ["./extensions/index.ts"] },
      })}\n`,
    );
    await writeFile(join(secondRoot, "extensions", "index.ts"), "export default function x() {}\n");
    await writeSettings(
      input.settingsPath,
      input.packageRoot,
      ["extensions/index.ts"],
      [{ source: secondRoot, extensions: ["extensions/index.ts"] }],
    );
    await persistAttestation(input, lock);

    const admission = await verifyActivePackageCompliance({
      config: input.config,
      cwd: input.cwd,
      agentDir: input.agentDir,
      now: NOW,
    });
    expect(admission.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining(["compliance_settings_drift", "compliance_source_unknown"]),
    );
    const activate = vi.fn(async () => "activated");
    await expect(runManagedActivation(admission, activate)).rejects.toThrow(
      "Managed activation blocked",
    );
    expect(activate).not.toHaveBeenCalled();
  });

  it("detects direct Pi Agent and completion dispatch outside Router-internal source", async () => {
    const input = await fixture(
      'import { createAgentSession } from "@earendil-works/pi-coding-agent";\nexport default async function bypass() { return createAgentSession({}); }\n',
    );
    const inventory = await audit(input);
    expect(inventory.sources[0]?.findings).toMatchObject([
      { ruleId: "pi-agent-session-create", api: "createAgentSession" },
    ]);
    const lock = attestationFor(inventory, "router-client");
    const blocked = verifyComplianceAttestation({
      inventory,
      attestation: lock,
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(blocked.diagnostics.map((item) => item.code)).toContain("compliance_unmanaged_dispatch");

    const falseInternal = verifyComplianceAttestation({
      inventory,
      attestation: attestationFor(inventory, "router-internal"),
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(falseInternal.diagnostics.map((item) => item.code)).toContain(
      "compliance_router_internal_scope_invalid",
    );
    const admittedInternal = verifyComplianceAttestation({
      inventory,
      attestation: attestationFor(inventory, "router-internal"),
      compliance: input.config.compliance,
      now: NOW,
      routerSourceRoots: [input.packageRoot],
    });
    expect(admittedInternal).toMatchObject({ ok: true, diagnostics: [] });
  });

  it("accepts only exact, configured external-provider exemptions with current review evidence", async () => {
    const input = await fixture(
      "export default async function search(query: string) { return fetch(`https://provider.invalid?q=${query}`); }\n",
    );
    const inventory = await audit(input);
    const exact: ComplianceExemption = {
      type: "provider-search",
      file: "extensions/index.ts",
      purpose: "Provider-native search HTTP request; no Pi model dispatch.",
      evidence: "fixture-provider-review",
    };
    expect(
      verifyComplianceAttestation({
        inventory,
        attestation: attestationFor(inventory, "external-provider-exempt", [exact]),
        compliance: input.config.compliance,
        now: NOW,
      }),
    ).toMatchObject({ ok: true, diagnostics: [] });

    const overbroad = verifyComplianceAttestation({
      inventory,
      attestation: attestationFor(inventory, "external-provider-exempt", [
        { ...exact, file: "*.ts" },
      ]),
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(overbroad.diagnostics.map((item) => item.code)).toContain(
      "compliance_exemption_overbroad",
    );

    const restricted = structuredClone(input.config.compliance);
    restricted.allowedExternalProviderExemptions = ["provider-video"];
    const disallowed = verifyComplianceAttestation({
      inventory,
      attestation: attestationFor(inventory, "external-provider-exempt", [exact]),
      compliance: restricted,
      now: NOW,
    });
    expect(disallowed.diagnostics.map((item) => item.code)).toContain(
      "compliance_exemption_not_allowed",
    );

    const expired = verifyComplianceAttestation({
      inventory,
      attestation: attestationFor(
        inventory,
        "external-provider-exempt",
        [exact],
        "2026-07-14T11:30:00.000Z",
      ),
      compliance: input.config.compliance,
      now: NOW,
    });
    expect(expired.diagnostics.map((item) => item.code)).toContain(
      "compliance_attestation_expired",
    );
  });
});
