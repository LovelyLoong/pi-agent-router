import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ExtensionAPI,
  ExtensionCommandContext,
  ModelRegistry,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import agentRouterExtension from "../extensions/index.js";
import {
  auditActiveComplianceSources,
  createComplianceAttestation,
} from "../src/compliance/index.js";
import { createStarterRouterConfigV2, writeStarterRouterConfigV2 } from "../src/config/index.js";
import type {
  RouteDecision,
  RouteEvent,
  RouteOutcome,
  TaskContract,
} from "../src/contracts/index.js";
import { PI_ROUTE_EVENT_BUS_TOPIC } from "../src/observability/index.js";
import {
  AGENT_ROUTER_DISCOVERY_TOPIC_V2,
  AGENT_ROUTER_JOB_AUDIT_TOPIC_V2,
  AGENT_ROUTER_SUPERVISOR_STATUS_TOPIC_V2,
} from "../src/service/index.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function temporaryAgentDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "pi-agent-router-extension-"));
  temporaryDirectories.push(directory);
  return directory;
}

async function writeComplianceLock(agentDir: string): Promise<void> {
  const config = createStarterRouterConfigV2();
  const inventory = await auditActiveComplianceSources({
    cwd: process.cwd(),
    agentDir,
    compliance: config.compliance,
  });
  const now = new Date();
  const attestation = createComplianceAttestation({
    inventory,
    generatedAt: now.toISOString(),
    reviews: new Map(
      inventory.sources.map((source) => [
        source.sourceId,
        {
          classification: source.findings.length > 0 ? "router-internal" : "no-pi-ai-dispatch",
          review: {
            reviewedBy: "extension-fixture",
            reviewedAt: now.toISOString(),
            validUntil: new Date(now.getTime() + 86_400_000).toISOString(),
            tools: ["pi-agent-router-compliance-v1"],
            evidence: ["extension-test-fixture"],
          },
        } as const,
      ]),
    ),
  });
  await writeFile(
    join(agentDir, config.compliance.attestationPath),
    `${JSON.stringify(attestation, null, 2)}\n`,
  );
}

function registry(): ModelRegistry {
  const ids = ["gpt-5.4-mini", "gpt-5.6-luna", "gpt-5.6-terra", "gpt-5.6-sol"];
  const models = ids.map((id) => ({
    provider: "openai-codex",
    id,
    name: id,
    api: "openai-responses",
    baseUrl: "https://example.invalid",
    reasoning: true,
    input: ["text", "image"],
    cost: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 400_000,
    maxTokens: 100_000,
  }));
  return {
    find: vi.fn((provider: string, id: string) =>
      models.find((model) => model.provider === provider && model.id === id),
    ),
    getAvailable: vi.fn(() => models),
  } as unknown as ModelRegistry;
}

type Command = {
  handler(args: string, ctx: ExtensionCommandContext): Promise<void> | void;
};

function harness() {
  const commands = new Map<string, Command>();
  const busListeners = new Map<string, (value: unknown) => void>();
  const lifecycle = new Map<string, (...args: unknown[]) => unknown>();
  const entries: Array<{ type: string; data: unknown }> = [];
  const pi = {
    registerEntryRenderer: vi.fn(),
    registerCommand(name: string, command: Command) {
      commands.set(name, command);
    },
    events: {
      on(name: string, listener: (value: unknown) => void) {
        busListeners.set(name, listener);
        return () => {
          if (busListeners.get(name) === listener) busListeners.delete(name);
        };
      },
      emit(name: string, value: unknown) {
        busListeners.get(name)?.(value);
      },
    },
    on(name: string, listener: (...args: unknown[]) => unknown) {
      lifecycle.set(name, listener);
    },
    appendEntry(type: string, data: unknown) {
      entries.push({ type, data });
    },
  } as unknown as ExtensionAPI;
  agentRouterExtension(pi);
  return { commands, busListeners, lifecycle, entries };
}

function context(modelRegistry = registry()) {
  const notify = vi.fn();
  const confirm = vi.fn(async () => true);
  const setStatus = vi.fn();
  return {
    cwd: process.cwd(),
    modelRegistry,
    hasUI: true,
    isProjectTrusted: vi.fn(() => true),
    ui: { notify, confirm, setStatus },
  } as unknown as ExtensionCommandContext & {
    ui: { notify: typeof notify; confirm: typeof confirm; setStatus: typeof setStatus };
  };
}

function auditEvents(): { requested: RouteEvent; finished: RouteEvent } {
  const task: TaskContract = {
    contractVersion: 1,
    taskId: "extension:audit",
    taskKind: "session-analysis",
    goalSummary: "[redacted goal]",
    requirements: {
      requiredCapabilities: ["analysis"],
      preferredCapabilities: [],
      allowedTools: ["read"],
      inputModalities: ["text"],
      minimumContextWindow: 1,
      requiresReasoning: true,
      sideEffectClass: "read",
      dataSensitivity: "sensitive",
      output: { kind: "text" },
    },
    context: { estimatedTokens: 1, bytes: 1, itemCount: 1 },
    budget: {
      routeTimeoutMs: 1_000,
      attemptTimeoutMs: 1_000,
      overallTimeoutMs: 2_000,
      maxAttempts: 1,
    },
    preferences: {},
  };
  const target = {
    candidateId: "mini",
    executorId: "pi",
    model: "provider/mini",
    thinkingLevel: "medium" as const,
  };
  const decision: RouteDecision = {
    contractVersion: 1,
    routeId: "route-extension",
    taskId: task.taskId,
    source: "router",
    ranked: [{ target, rank: 1, confidence: 0.8, reason: "redacted" }],
    decidedAt: "2026-01-01T00:00:00.000Z",
  };
  const outcome: RouteOutcome = {
    contractVersion: 1,
    routeId: decision.routeId,
    taskId: task.taskId,
    decision,
    attempts: [
      {
        attemptId: "attempt-1",
        routeId: decision.routeId,
        taskId: task.taskId,
        target,
        startedAt: "2026-01-01T00:00:00.000Z",
        finishedAt: "2026-01-01T00:00:00.100Z",
        elapsedMs: 100,
      },
    ],
    success: true,
    selectedTarget: target,
    finishedAt: "2026-01-01T00:00:00.100Z",
  };
  return {
    requested: {
      contractVersion: 1,
      eventId: "event-requested",
      routeId: decision.routeId,
      taskId: task.taskId,
      timestamp: "2026-01-01T00:00:00.000Z",
      type: "route.requested",
      task,
    },
    finished: {
      contractVersion: 1,
      eventId: "event-finished",
      routeId: decision.routeId,
      taskId: task.taskId,
      timestamp: "2026-01-01T00:00:00.100Z",
      type: "route.finished",
      outcome,
    },
  };
}

describe("Pi extension lifecycle", () => {
  it("registers explicit commands/renderers without creating configuration at load", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);

    const state = harness();

    expect(state.commands.has("agent-router")).toBe(true);
    expect(state.busListeners.has(PI_ROUTE_EVENT_BUS_TOPIC)).toBe(true);
    await expect(readFile(join(agentDir, "agent-router.json"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("writes starter configuration only through the explicit setup command and never overwrites", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
    const state = harness();
    const command = state.commands.get("agent-router");
    if (!command) throw new Error("Agent Router command was not registered.");
    const ctx = context();

    await command.handler("setup", ctx);
    const first = await readFile(join(agentDir, "agent-router.json"), "utf8");
    await command.handler("setup", ctx);
    const second = await readFile(join(agentDir, "agent-router.json"), "utf8");

    expect(first).toContain('"configVersion": 2');
    expect(second).toBe(first);
    expect(ctx.ui.notify).toHaveBeenCalledWith(
      expect.stringContaining("overwrite existing"),
      "error",
    );
  });

  it("registers V2 discovery and renders typed supervisor status without model work", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
    await writeStarterRouterConfigV2(join(agentDir, "agent-router.json"));
    await writeComplianceLock(agentDir);
    const state = harness();
    const command = state.commands.get("agent-router");
    if (!command) throw new Error("Agent Router command was not registered.");
    const ctx = context();

    expect(state.busListeners.has(AGENT_ROUTER_DISCOVERY_TOPIC_V2)).toBe(true);
    expect(state.lifecycle.has("session_before_compact")).toBe(true);
    expect(state.lifecycle.has("session_before_tree")).toBe(true);
    await state.lifecycle.get("session_start")?.({}, ctx);
    await command.handler("status", ctx);

    expect(state.entries.at(-1)).toMatchObject({
      type: "pi-agent-router.status",
      data: expect.stringContaining("Agent Router Supervisor · accepting"),
    });
    expect(ctx.ui.setStatus).toHaveBeenCalledWith(
      "pi-agent-router",
      "agents 0 · queued 0 · degraded 0",
    );
    state.busListeners.get(AGENT_ROUTER_SUPERVISOR_STATUS_TOPIC_V2)?.({
      state: "accepting",
      queuedJobs: 2,
      activeFullAgentJobs: 1,
      activeCompletionJobs: 1,
      activeControlPlaneJobs: 0,
      activeOwners: 2,
      quarantinedCleanupItems: 0,
      degradedReasons: [],
    });
    expect(ctx.ui.setStatus).toHaveBeenLastCalledWith(
      "pi-agent-router",
      "agents 2 · queued 2 · degraded 0",
    );
    state.busListeners.get(AGENT_ROUTER_JOB_AUDIT_TOPIC_V2)?.({
      contractVersion: 2,
      auditId: "audit:test",
      jobId: "job:test",
      terminalStatus: "succeeded",
      cleanup: { ok: true },
      ownerKind: "session",
      processEscalated: false,
    });
    expect(state.entries.at(-1)).toMatchObject({
      type: "pi-agent-router.job-audit",
      data: { jobId: "job:test", terminalStatus: "succeeded" },
    });
    await state.lifecycle.get("session_shutdown")?.();
    expect(state.busListeners.has(AGENT_ROUTER_DISCOVERY_TOPIC_V2)).toBe(false);
  });

  it("surfaces missing compliance evidence as a blocking degraded TUI state", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
    await writeStarterRouterConfigV2(join(agentDir, "agent-router.json"));
    const state = harness();
    const command = state.commands.get("agent-router");
    if (!command) throw new Error("Agent Router command was not registered.");
    const ctx = context();

    await state.lifecycle.get("session_start")?.({}, ctx);
    await command.handler("status", ctx);
    expect(state.entries.at(-1)).toMatchObject({
      type: "pi-agent-router.status",
      data: expect.stringContaining("Agent Router Supervisor · degraded"),
    });
    expect(String(state.entries.at(-1)?.data)).toContain("compliance_attestation_missing");
    expect(ctx.ui.setStatus).toHaveBeenCalledWith(
      "pi-agent-router",
      expect.stringContaining("degraded"),
    );

    await command.handler("service", ctx);
    expect(String(state.entries.at(-1)?.data)).toContain("compliance-degraded");
    expect(String(state.entries.at(-1)?.data)).toContain("last compliant settings backup");
    expect(ctx.ui.notify).toHaveBeenLastCalledWith(
      expect.stringContaining("compliance blocks managed work"),
      "warning",
    );
    await state.lifecycle.get("session_shutdown")?.();
  });

  it("routes operational subcommands through the typed V2 service boundary", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
    await writeStarterRouterConfigV2(join(agentDir, "agent-router.json"));
    await writeComplianceLock(agentDir);
    const state = harness();
    const command = state.commands.get("agent-router");
    if (!command) throw new Error("Agent Router command was not registered.");
    const ctx = context();

    await state.lifecycle.get("session_start")?.({}, ctx);
    for (const args of ["service", "jobs", "job missing", "tree", "audit", "janitor", "doctor"]) {
      await command.handler(args, ctx);
    }

    expect(state.entries.map((entry) => entry.type)).toEqual(
      expect.arrayContaining(["pi-agent-router.status", "pi-agent-router.doctor"]),
    );
    expect(state.entries.map((entry) => String(entry.data)).join("\n")).toEqual(
      expect.stringContaining("Agent Router janitor"),
    );
    expect(state.entries.map((entry) => String(entry.data)).join("\n")).toEqual(
      expect.stringContaining("Agent Router Supervisor Doctor · ok"),
    );

    await command.handler("drain", ctx);
    expect(ctx.ui.confirm).toHaveBeenCalledWith(
      "Drain the Agent Router supervisor?",
      expect.stringContaining("stops new admission"),
    );
    expect(ctx.ui.notify).toHaveBeenCalledWith("Agent Router supervisor drained.", "info");

    await state.lifecycle.get("session_shutdown")?.();
    expect(state.busListeners.has(AGENT_ROUTER_DISCOVERY_TOPIC_V2)).toBe(false);
  });

  it("turns redacted route events into one compact expandable transcript entry", async () => {
    const agentDir = await temporaryAgentDir();
    vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
    const state = harness();
    const listener = state.busListeners.get(PI_ROUTE_EVENT_BUS_TOPIC);
    if (!listener) throw new Error("Route event listener was not registered.");
    const events = auditEvents();

    listener(events.requested);
    listener(events.finished);

    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({
      type: "pi-agent-router.route-audit",
      data: {
        version: 1,
        taskKind: "session-analysis",
        success: true,
        selectedTarget: { model: "provider/mini", thinkingLevel: "medium" },
      },
    });
    await state.lifecycle.get("session_shutdown")?.();
  });
});
