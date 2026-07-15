import type {
  ExtensionContext,
  ModelRegistry,
  SessionBeforeCompactEvent,
  SessionBeforeTreeEvent,
} from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";
import {
  type AgentJobResultV2,
  type AgentJobTerminalStatus,
  validateAgentJobDescriptorV2,
} from "../src/contracts/index.js";
import {
  type AgentRouterServiceJobRequestV2,
  type AgentRouterServiceV2,
  handleSessionBeforeCompact,
  handleSessionBeforeTree,
} from "../src/service/index.js";
import type { AgentWorkerExecution } from "../src/worker/index.js";

const PRIVATE_SENTINEL = "PRIVATE_COMPACTION_SENTINEL";
const PRIVATE_TREE_SENTINEL = "PRIVATE_TREE_SENTINEL";
const PRIVATE_PATH = "C:/private/workspace/secret.ts";
const FIXED_NOW = Date.parse("2026-07-15T00:00:00.000Z");

interface FakeServiceOptions {
  status?: AgentJobTerminalStatus;
  cleanupComplete?: boolean;
  output?: unknown;
  error?: Error;
}

function context(notify = vi.fn()): ExtensionContext {
  return {
    cwd: "C:/private/workspace",
    modelRegistry: {} as ModelRegistry,
    sessionManager: {
      getSessionId: () => "private-session-identity",
    },
    isProjectTrusted: () => true,
    ui: { notify },
  } as unknown as ExtensionContext;
}

function message(text: string) {
  return {
    role: "user" as const,
    content: [{ type: "text" as const, text }],
    timestamp: FIXED_NOW,
  };
}

function compactEvent(
  reason: SessionBeforeCompactEvent["reason"] = "manual",
  signal = new AbortController().signal,
  split = false,
): SessionBeforeCompactEvent {
  return {
    type: "session_before_compact",
    preparation: {
      firstKeptEntryId: "private-entry-kept",
      messagesToSummarize: [message(PRIVATE_SENTINEL)],
      turnPrefixMessages: split ? [message("PRIVATE_SPLIT_PREFIX")] : [],
      isSplitTurn: split,
      tokensBefore: 12_345,
      previousSummary: "PRIVATE_PREVIOUS_SUMMARY",
      fileOps: {
        read: new Set([PRIVATE_PATH]),
        written: new Set<string>(),
        edited: new Set<string>(),
      },
      settings: { enabled: true, reserveTokens: 2_048, keepRecentTokens: 1_024 },
    },
    branchEntries: [],
    customInstructions: "PRIVATE_CUSTOM_INSTRUCTIONS",
    reason,
    willRetry: reason === "overflow",
    signal,
  };
}

function treeEvent(
  userWantsSummary = true,
  signal = new AbortController().signal,
): SessionBeforeTreeEvent {
  return {
    type: "session_before_tree",
    preparation: {
      targetId: "private-tree-target",
      oldLeafId: "private-tree-old-leaf",
      commonAncestorId: "private-tree-ancestor",
      entriesToSummarize: [
        {
          type: "message",
          id: "private-tree-entry",
          parentId: null,
          timestamp: new Date(FIXED_NOW).toISOString(),
          message: message(PRIVATE_TREE_SENTINEL),
        },
      ],
      userWantsSummary,
      customInstructions: "PRIVATE_TREE_INSTRUCTIONS",
      replaceInstructions: true,
      label: "PRIVATE_TREE_LABEL",
    },
    signal,
  };
}

function defaultOutput() {
  return {
    summary: "## Goal\nPreserve the supervised checkpoint.",
    firstKeptEntryId: "private-entry-kept",
    tokensBefore: 12_345,
    details: { readFiles: [PRIVATE_PATH], modifiedFiles: [] },
  };
}

function treeOutput() {
  return {
    summary: "The user explored a different conversation branch before returning here.",
    readFiles: [PRIVATE_PATH],
    modifiedFiles: [],
  };
}

function service(options: FakeServiceOptions = {}) {
  const requests: AgentRouterServiceJobRequestV2<AgentWorkerExecution>[] = [];
  const fake = {
    async runJob(request: AgentRouterServiceJobRequestV2<AgentWorkerExecution>) {
      requests.push(request);
      if (options.error) throw options.error;
      const descriptor = request.job.descriptor;
      const status = options.status ?? "succeeded";
      return {
        contractVersion: 2,
        jobId: descriptor.jobId,
        status,
        cleanupComplete: options.cleanupComplete ?? true,
        output: options.output ?? defaultOutput(),
        inspection: {
          contractVersion: 2,
          jobId: descriptor.jobId,
          jobClass: descriptor.jobClass,
          priority: descriptor.priority,
          owner: descriptor.owner,
          dependencyIds: [],
          lifecycleState: "released",
          terminalStatus: status,
          submittedAt: descriptor.submittedAt,
          deadlineAt: descriptor.deadlineAt,
        },
      } satisfies AgentJobResultV2<unknown>;
    },
  } as unknown as AgentRouterServiceV2;
  return { fake, requests };
}

describe("supervised session compaction hook", () => {
  it.each([
    "manual",
    "threshold",
    "overflow",
  ] as const)("submits private %s compaction as a minimized cleanup-gated job", async (reason) => {
    const { fake, requests } = service();
    const event = compactEvent(reason, new AbortController().signal, reason === "threshold");

    const result = await handleSessionBeforeCompact(fake, event, context(), {
      now: () => FIXED_NOW,
      uuid: () => "fixed-uuid",
    });

    expect(result).toEqual({ compaction: defaultOutput() });
    expect(requests).toHaveLength(1);
    const request = requests[0];
    if (!request) throw new Error("Expected summary request.");
    expect(validateAgentJobDescriptorV2(request.job.descriptor)).toMatchObject({ ok: true });
    expect(request.job.descriptor).toMatchObject({
      contractVersion: 2,
      jobId: "session-summary:compact:fixed-uuid",
      jobClass: "completion",
      priority: "interactive",
      owner: { kind: "session", policy: { mode: "bound" } },
      dependencies: { dependsOn: [], onFailure: "skip" },
      isolation: "process",
      retention: { mode: "ephemeral" },
      capabilityNames: [],
      task: {
        taskKind: "session-compaction",
        requirements: {
          allowedTools: [],
          dataSensitivity: "sensitive",
          sideEffectClass: "none",
        },
      },
    });
    expect(request.job.signal).toBe(event.signal);
    expect(request.job.descriptor.owner.ownerId).not.toContain("private-session-identity");
    const publicMetadata = JSON.stringify(request.job.descriptor);
    expect(publicMetadata).not.toContain(PRIVATE_SENTINEL);
    expect(publicMetadata).not.toContain(PRIVATE_PATH);
    expect(publicMetadata).not.toContain("private-entry-kept");
    const execution = request.job.execution.payload;
    expect(execution).toMatchObject({
      kind: "session-compaction",
      customInstructions: "PRIVATE_CUSTOM_INSTRUCTIONS",
      preparation: {
        firstKeptEntryId: "private-entry-kept",
        isSplitTurn: reason === "threshold",
        previousSummary: "PRIVATE_PREVIOUS_SUMMARY",
        fileOps: { read: [PRIVATE_PATH], written: [], edited: [] },
      },
    });
    expect(JSON.stringify(execution)).toContain(PRIVATE_SENTINEL);
    if (reason === "threshold") {
      expect(JSON.stringify(execution)).toContain("PRIVATE_SPLIT_PREFIX");
    }
  });

  it.each([
    ["service error", { error: new Error(PRIVATE_SENTINEL) }],
    ["failed status", { status: "failed" as const }],
    ["incomplete cleanup", { cleanupComplete: false }],
    ["empty summary", { output: { ...defaultOutput(), summary: "" } }],
    [
      "changed first-kept entry",
      { output: { ...defaultOutput(), firstKeptEntryId: "different-entry" } },
    ],
  ] as const)("cancels visibly without foreground fallback on %s", async (_label, options) => {
    const notify = vi.fn();
    const { fake } = service(options);

    const result = await handleSessionBeforeCompact(fake, compactEvent(), context(notify), {
      now: () => FIXED_NOW,
      uuid: () => "failure-uuid",
    });

    expect(result).toEqual({ cancel: true });
    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(
      "Agent Router compaction failed; the session was preserved. Run /agent-router doctor for details.",
      "error",
    );
    expect(JSON.stringify(notify.mock.calls)).not.toContain(PRIVATE_SENTINEL);
  });

  it("cancels an already-aborted owner without submission or noisy notification", async () => {
    const notify = vi.fn();
    const controller = new AbortController();
    controller.abort("caller-cancelled");
    const { fake, requests } = service();

    await expect(
      handleSessionBeforeCompact(fake, compactEvent("manual", controller.signal), context(notify)),
    ).resolves.toEqual({ cancel: true });
    expect(requests).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("supervised session tree hook", () => {
  it("performs no model work when navigation does not request a summary", async () => {
    const { fake, requests } = service();

    await expect(
      handleSessionBeforeTree(fake, treeEvent(false), context()),
    ).resolves.toBeUndefined();
    expect(requests).toEqual([]);
  });

  it("performs no model work when there are no abandoned entries", async () => {
    const { fake, requests } = service();
    const event = treeEvent();
    event.preparation.entriesToSummarize = [];

    await expect(handleSessionBeforeTree(fake, event, context())).resolves.toBeUndefined();
    expect(requests).toEqual([]);
  });

  it("submits private branch entries without overriding Pi navigation or label state", async () => {
    const { fake, requests } = service({ output: treeOutput() });
    const event = treeEvent();

    const result = await handleSessionBeforeTree(fake, event, context(), {
      now: () => FIXED_NOW,
      uuid: () => "tree-uuid",
      treeReserveTokens: 4_096,
    });

    expect(result).toEqual({
      summary: {
        summary: treeOutput().summary,
        details: { readFiles: [PRIVATE_PATH], modifiedFiles: [] },
      },
    });
    expect(event.preparation.label).toBe("PRIVATE_TREE_LABEL");
    expect(requests).toHaveLength(1);
    const request = requests[0];
    if (!request) throw new Error("Expected tree summary request.");
    expect(validateAgentJobDescriptorV2(request.job.descriptor)).toMatchObject({ ok: true });
    expect(request.job.descriptor).toMatchObject({
      jobId: "session-summary:tree:tree-uuid",
      jobClass: "completion",
      priority: "interactive",
      owner: { kind: "session", policy: { mode: "bound" } },
      dependencies: { dependsOn: [], onFailure: "skip" },
      isolation: "process",
      retention: { mode: "ephemeral" },
      capabilityNames: [],
      task: {
        taskKind: "session-tree-summary",
        requirements: {
          allowedTools: [],
          output: { kind: "structured", contractName: "pi-branch-summary-result.v1" },
          dataSensitivity: "sensitive",
        },
      },
    });
    expect(request.job.signal).toBe(event.signal);
    expect(request.job.descriptor.owner.ownerId).not.toContain("private-session-identity");
    const publicMetadata = JSON.stringify(request.job.descriptor);
    for (const value of [
      PRIVATE_TREE_SENTINEL,
      PRIVATE_PATH,
      "private-tree-entry",
      "private-tree-target",
      "PRIVATE_TREE_INSTRUCTIONS",
      "PRIVATE_TREE_LABEL",
    ]) {
      expect(publicMetadata).not.toContain(value);
    }
    const execution = request.job.execution.payload;
    expect(execution).toMatchObject({
      kind: "session-tree-summary",
      customInstructions: "PRIVATE_TREE_INSTRUCTIONS",
      replaceInstructions: true,
      reserveTokens: 4_096,
    });
    expect(JSON.stringify(execution)).toContain(PRIVATE_TREE_SENTINEL);
    expect(JSON.stringify(execution)).toContain("private-tree-entry");
    expect(JSON.stringify(execution)).not.toContain("PRIVATE_TREE_LABEL");
    expect(JSON.stringify(execution)).not.toContain("private-tree-target");
  });

  it.each([
    ["service error", { error: new Error(PRIVATE_TREE_SENTINEL) }],
    ["failed status", { status: "failed" as const, output: treeOutput() }],
    ["incomplete cleanup", { cleanupComplete: false, output: treeOutput() }],
    ["empty summary", { output: { ...treeOutput(), summary: "" } }],
    ["malformed file details", { output: { ...treeOutput(), readFiles: [42] } }],
  ] as const)("cancels tree navigation visibly on %s", async (_label, options) => {
    const notify = vi.fn();
    const { fake } = service(options);

    const result = await handleSessionBeforeTree(fake, treeEvent(), context(notify), {
      now: () => FIXED_NOW,
      uuid: () => "tree-failure-uuid",
      treeReserveTokens: 4_096,
    });

    expect(result).toEqual({ cancel: true });
    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(
      "Agent Router branch summary failed; the current tree position was preserved. Run /agent-router doctor for details.",
      "error",
    );
    expect(JSON.stringify(notify.mock.calls)).not.toContain(PRIVATE_TREE_SENTINEL);
  });

  it("cancels an aborted tree summary without submission or notification", async () => {
    const notify = vi.fn();
    const controller = new AbortController();
    controller.abort("tree-cancelled");
    const { fake, requests } = service({ output: treeOutput() });

    await expect(
      handleSessionBeforeTree(fake, treeEvent(true, controller.signal), context(notify)),
    ).resolves.toEqual({ cancel: true });
    expect(requests).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });
});
