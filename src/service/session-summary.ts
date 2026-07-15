import { createHash, randomUUID } from "node:crypto";
import {
  type ExtensionContext,
  estimateTokens,
  getAgentDir,
  type SessionBeforeCompactEvent,
  type SessionBeforeTreeEvent,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { AgentJobDescriptorV2, TaskContract } from "../contracts/index.js";
import type { AgentWorkerCompactionPreparation, AgentWorkerExecution } from "../worker/index.js";
import type { AgentRouterServiceJobRequestV2, AgentRouterServiceV2 } from "./contracts.js";

const SUMMARY_ROUTE_TIMEOUT_MS = 30_000;
const SUMMARY_ATTEMPT_TIMEOUT_MS = 180_000;
const SUMMARY_OVERALL_TIMEOUT_MS = 420_000;
const SUMMARY_MAX_ATTEMPTS = 3;
const COMPACTION_FAILURE_NOTICE =
  "Agent Router compaction failed; the session was preserved. Run /agent-router doctor for details.";
const TREE_FAILURE_NOTICE =
  "Agent Router branch summary failed; the current tree position was preserved. Run /agent-router doctor for details.";

interface SummaryFileDetails {
  readFiles: string[];
  modifiedFiles: string[];
}

interface CompactionWorkerResult {
  summary: string;
  firstKeptEntryId: string;
  tokensBefore: number;
  details: SummaryFileDetails;
}

interface TreeSummaryWorkerResult extends SummaryFileDetails {
  summary: string;
}

interface TreeSummaryResult {
  summary: string;
  details: SummaryFileDetails;
}

type CompactionPreparation = SessionBeforeCompactEvent["preparation"];
type SessionBeforeCompactResult = { cancel: true } | { compaction: CompactionWorkerResult };
type SessionBeforeTreeResult = { cancel: true } | { summary: TreeSummaryResult };

export interface SessionSummaryJobDependencies {
  now?: (() => number) | undefined;
  uuid?: (() => string) | undefined;
  treeReserveTokens?: number | undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function encodedBytes(value: unknown): number {
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error("Private summary payload is not serializable.");
  return Buffer.byteLength(encoded, "utf8");
}

function opaqueSessionOwner(feature: string, sessionId: string): string {
  const digest = createHash("sha256").update(`${feature}\0${sessionId}`).digest("hex").slice(0, 32);
  return `pi-session-summary:${feature}:${digest}`;
}

function privateCompactionPreparation(
  preparation: CompactionPreparation,
): AgentWorkerCompactionPreparation {
  return {
    firstKeptEntryId: preparation.firstKeptEntryId,
    messagesToSummarize: preparation.messagesToSummarize,
    turnPrefixMessages: preparation.turnPrefixMessages,
    isSplitTurn: preparation.isSplitTurn,
    tokensBefore: preparation.tokensBefore,
    ...(preparation.previousSummary === undefined
      ? {}
      : { previousSummary: preparation.previousSummary }),
    fileOps: {
      read: [...preparation.fileOps.read],
      written: [...preparation.fileOps.written],
      edited: [...preparation.fileOps.edited],
    },
    settings: { ...preparation.settings },
  };
}

function compactionEstimatedTokens(preparation: CompactionPreparation): number {
  const messages = [...preparation.messagesToSummarize, ...preparation.turnPrefixMessages];
  const messageTokens = messages.reduce((total, message) => total + estimateTokens(message), 0);
  const summaryTokens = Math.ceil((preparation.previousSummary?.length ?? 0) / 4);
  return Math.max(0, messageTokens + summaryTokens);
}

function summaryTask(options: {
  taskId: string;
  taskKind: string;
  goalSummary: string;
  contractName: string;
  estimatedTokens: number;
  bytes: number;
  itemCount: number;
  reserveTokens: number;
}): TaskContract {
  return {
    contractVersion: 1,
    taskId: options.taskId,
    taskKind: options.taskKind,
    goalSummary: options.goalSummary,
    requirements: {
      requiredCapabilities: ["analysis"],
      preferredCapabilities: ["long-context"],
      allowedTools: [],
      inputModalities: ["text"],
      minimumContextWindow: Math.max(1, options.estimatedTokens + options.reserveTokens),
      requiresReasoning: false,
      sideEffectClass: "none",
      dataSensitivity: "sensitive",
      output: { kind: "structured", contractName: options.contractName },
    },
    context: {
      estimatedTokens: options.estimatedTokens,
      bytes: options.bytes,
      itemCount: options.itemCount,
    },
    budget: {
      routeTimeoutMs: SUMMARY_ROUTE_TIMEOUT_MS,
      attemptTimeoutMs: SUMMARY_ATTEMPT_TIMEOUT_MS,
      overallTimeoutMs: SUMMARY_OVERALL_TIMEOUT_MS,
      maxAttempts: SUMMARY_MAX_ATTEMPTS,
    },
    preferences: { quality: 80, cost: 50, latency: 80 },
  };
}

function summaryDescriptor(options: {
  feature: "compact" | "tree";
  uuid: string;
  now: number;
  task: TaskContract;
  ctx: ExtensionContext;
}): AgentJobDescriptorV2 {
  return {
    contractVersion: 2,
    jobId: `session-summary:${options.feature}:${options.uuid}`,
    submittedAt: new Date(options.now).toISOString(),
    deadlineAt: new Date(options.now + SUMMARY_OVERALL_TIMEOUT_MS).toISOString(),
    jobClass: "completion",
    priority: "interactive",
    owner: {
      ownerId: opaqueSessionOwner(options.feature, options.ctx.sessionManager.getSessionId()),
      kind: "session",
      policy: { mode: "bound" },
    },
    dependencies: { dependsOn: [], onFailure: "skip" },
    isolation: "process",
    retention: { mode: "ephemeral" },
    task: options.task,
    capabilityNames: [],
  };
}

function compactionRequest(
  event: SessionBeforeCompactEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies,
): AgentRouterServiceJobRequestV2<AgentWorkerExecution> {
  const now = dependencies.now?.() ?? Date.now();
  const uuid = dependencies.uuid?.() ?? randomUUID();
  const execution: AgentWorkerExecution = {
    kind: "session-compaction",
    preparation: privateCompactionPreparation(event.preparation),
    ...(event.customInstructions === undefined
      ? {}
      : { customInstructions: event.customInstructions }),
  };
  const task = summaryTask({
    taskId: `session-compact:${uuid}`,
    taskKind: "session-compaction",
    goalSummary: "Create a Pi-compatible context compaction summary from private session input.",
    contractName: "pi-compaction-result.v1",
    estimatedTokens: compactionEstimatedTokens(event.preparation),
    bytes: encodedBytes(execution),
    itemCount:
      event.preparation.messagesToSummarize.length + event.preparation.turnPrefixMessages.length,
    reserveTokens: event.preparation.settings.reserveTokens,
  });
  const descriptor = summaryDescriptor({ feature: "compact", uuid, now, task, ctx });
  return {
    modelRegistry: ctx.modelRegistry,
    cwd: ctx.cwd,
    job: {
      descriptor,
      execution: { payload: execution },
      signal: event.signal,
    },
  };
}

function parseCompactionOutput(
  value: unknown,
  preparation: CompactionPreparation,
): CompactionWorkerResult {
  const output = record(value);
  const details = record(output?.details);
  if (
    !output ||
    typeof output.summary !== "string" ||
    output.summary.trim().length === 0 ||
    output.firstKeptEntryId !== preparation.firstKeptEntryId ||
    output.tokensBefore !== preparation.tokensBefore ||
    !details ||
    !stringList(details.readFiles) ||
    !stringList(details.modifiedFiles)
  ) {
    throw new Error("Supervised compaction returned an invalid Pi result.");
  }
  return {
    summary: output.summary,
    firstKeptEntryId: preparation.firstKeptEntryId,
    tokensBefore: preparation.tokensBefore,
    details: {
      readFiles: [...details.readFiles],
      modifiedFiles: [...details.modifiedFiles],
    },
  };
}

export async function runSupervisedSessionCompaction(
  service: AgentRouterServiceV2,
  event: SessionBeforeCompactEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies = {},
): Promise<CompactionWorkerResult> {
  const result = await service.runJob<CompactionWorkerResult, AgentWorkerExecution>(
    compactionRequest(event, ctx, dependencies),
  );
  if (result.status !== "succeeded") {
    throw new Error(`Supervised compaction ended with '${result.status}'.`);
  }
  if (!result.cleanupComplete) {
    throw new Error("Supervised compaction did not complete cleanup.");
  }
  return parseCompactionOutput(result.output, event.preparation);
}

export async function handleSessionBeforeCompact(
  service: AgentRouterServiceV2,
  event: SessionBeforeCompactEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies = {},
): Promise<SessionBeforeCompactResult> {
  if (event.signal.aborted) return { cancel: true };
  try {
    return {
      compaction: await runSupervisedSessionCompaction(service, event, ctx, dependencies),
    };
  } catch {
    if (!event.signal.aborted) ctx.ui.notify(COMPACTION_FAILURE_NOTICE, "error");
    return { cancel: true };
  }
}

function treeReserveTokens(
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies,
): number {
  const reserveTokens =
    dependencies.treeReserveTokens ??
    SettingsManager.create(ctx.cwd, getAgentDir(), {
      projectTrusted: ctx.isProjectTrusted(),
    }).getBranchSummarySettings().reserveTokens;
  if (!Number.isInteger(reserveTokens) || reserveTokens <= 0) {
    throw new Error("Tree summary reserve tokens must be a positive integer.");
  }
  return reserveTokens;
}

function treeSummaryRequest(
  event: SessionBeforeTreeEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies,
): AgentRouterServiceJobRequestV2<AgentWorkerExecution> {
  const now = dependencies.now?.() ?? Date.now();
  const uuid = dependencies.uuid?.() ?? randomUUID();
  const reserveTokens = treeReserveTokens(ctx, dependencies);
  const execution: AgentWorkerExecution = {
    kind: "session-tree-summary",
    entries: event.preparation.entriesToSummarize,
    ...(event.preparation.customInstructions === undefined
      ? {}
      : { customInstructions: event.preparation.customInstructions }),
    ...(event.preparation.replaceInstructions === undefined
      ? {}
      : { replaceInstructions: event.preparation.replaceInstructions }),
    reserveTokens,
  };
  const bytes = encodedBytes(execution);
  const task = summaryTask({
    taskId: `session-tree:${uuid}`,
    taskKind: "session-tree-summary",
    goalSummary: "Create a Pi-compatible abandoned-branch summary from private session input.",
    contractName: "pi-branch-summary-result.v1",
    estimatedTokens: Math.ceil(bytes / 4),
    bytes,
    itemCount: event.preparation.entriesToSummarize.length,
    reserveTokens,
  });
  const descriptor = summaryDescriptor({ feature: "tree", uuid, now, task, ctx });
  return {
    modelRegistry: ctx.modelRegistry,
    cwd: ctx.cwd,
    job: {
      descriptor,
      execution: { payload: execution },
      signal: event.signal,
    },
  };
}

function parseTreeSummaryOutput(value: unknown): TreeSummaryResult {
  const output = record(value);
  if (
    !output ||
    typeof output.summary !== "string" ||
    output.summary.trim().length === 0 ||
    !stringList(output.readFiles) ||
    !stringList(output.modifiedFiles)
  ) {
    throw new Error("Supervised tree summary returned an invalid Pi result.");
  }
  return {
    summary: output.summary,
    details: {
      readFiles: [...output.readFiles],
      modifiedFiles: [...output.modifiedFiles],
    },
  };
}

export async function runSupervisedSessionTreeSummary(
  service: AgentRouterServiceV2,
  event: SessionBeforeTreeEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies = {},
): Promise<TreeSummaryResult> {
  const result = await service.runJob<TreeSummaryWorkerResult, AgentWorkerExecution>(
    treeSummaryRequest(event, ctx, dependencies),
  );
  if (result.status !== "succeeded") {
    throw new Error(`Supervised tree summary ended with '${result.status}'.`);
  }
  if (!result.cleanupComplete) {
    throw new Error("Supervised tree summary did not complete cleanup.");
  }
  return parseTreeSummaryOutput(result.output);
}

export async function handleSessionBeforeTree(
  service: AgentRouterServiceV2,
  event: SessionBeforeTreeEvent,
  ctx: ExtensionContext,
  dependencies: SessionSummaryJobDependencies = {},
): Promise<SessionBeforeTreeResult | undefined> {
  if (!event.preparation.userWantsSummary || event.preparation.entriesToSummarize.length === 0) {
    return undefined;
  }
  if (event.signal.aborted) return { cancel: true };
  try {
    return {
      summary: await runSupervisedSessionTreeSummary(service, event, ctx, dependencies),
    };
  } catch {
    if (!event.signal.aborted) ctx.ui.notify(TREE_FAILURE_NOTICE, "error");
    return { cancel: true };
  }
}
