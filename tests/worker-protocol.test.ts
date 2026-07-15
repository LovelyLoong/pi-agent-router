import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  AgentWorkerClient,
  type AgentWorkerExecution,
  assertValidWorkerAttemptRequest,
} from "../src/worker/index.js";
import { echoCapability, workerRequest } from "./helpers/worker-fixtures.js";

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "pi-agent-worker-protocol-"));
  temporaryDirectories.push(path);
  return path;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

function faultClient(fault: string): AgentWorkerClient {
  return new AgentWorkerClient({
    environment: {
      PI_AGENT_ROUTER_TEST_MODE: "deterministic",
      PI_AGENT_ROUTER_TEST_FAULT: fault,
    },
  });
}

function userMessage(text: string): unknown {
  return {
    role: "user",
    content: [{ type: "text", text }],
    timestamp: Date.now(),
  };
}

function compactionExecution(): AgentWorkerExecution {
  return {
    kind: "session-compaction",
    customInstructions: "Preserve the verified checkpoint.",
    preparation: {
      firstKeptEntryId: "entry:kept",
      messagesToSummarize: [userMessage("PRIVATE_COMPACTION_SENTINEL")],
      turnPrefixMessages: [],
      isSplitTurn: false,
      tokensBefore: 4_096,
      fileOps: {
        read: ["src/read-only.ts"],
        written: [],
        edited: ["src/modified.ts"],
      },
      settings: { enabled: true, reserveTokens: 2_048, keepRecentTokens: 1_024 },
    },
  };
}

function treeSummaryExecution(): AgentWorkerExecution {
  return {
    kind: "session-tree-summary",
    entries: [
      {
        type: "message",
        id: "entry:private",
        parentId: null,
        timestamp: Date.now(),
        message: userMessage("PRIVATE_TREE_SENTINEL"),
      },
    ],
    customInstructions: "Focus on the branch decision.",
    replaceInstructions: false,
    reserveTokens: 2_048,
  };
}

describe("versioned worker protocol validation", () => {
  it.each([
    ["malformed", "invalid_protocol"],
    ["oversize", "frame_too_large"],
    ["disconnect", "worker_disconnected"],
    ["identity-mismatch", "identity_mismatch"],
    ["unknown-capability", "capability_unknown"],
    ["schema-violation", "capability_schema"],
    ["oversize-arguments", "frame_too_large"],
  ] as const)("fails closed for %s worker frames", async (fault, code) => {
    const request = await workerRequest(await temporaryDirectory(), {
      capabilities: [echoCapability()],
    });
    await expect(faultClient(fault).runAttempt(request)).rejects.toMatchObject({ code });
  });

  it.each([
    ["compaction", compactionExecution(), "WORKER_COMPLETION_OK"],
    ["tree summary", treeSummaryExecution(), "Summary of that exploration"],
  ] as const)(
    "executes a private %s capsule in the isolated Worker",
    async (_label, execution, text) => {
      const request = await workerRequest(await temporaryDirectory(), {
        execution,
        capabilities: [],
      });

      const result = await new AgentWorkerClient({
        environment: { PI_AGENT_ROUTER_TEST_MODE: "deterministic" },
      }).runAttempt(request);

      expect(result).toMatchObject({ status: "succeeded", cleanup: { ok: true } });
      expect(JSON.stringify(result.result)).toContain(text);
      if (execution.kind === "session-compaction") {
        expect(result.result).toMatchObject({
          firstKeptEntryId: "entry:kept",
          tokensBefore: 4_096,
          details: {
            readFiles: ["src/read-only.ts"],
            modifiedFiles: ["src/modified.ts"],
          },
        });
      } else {
        expect(result.result).toMatchObject({ readFiles: [], modifiedFiles: [] });
      }
    },
    20_000,
  );

  it("keeps split-turn history and prefix calls inside one private Worker result", async () => {
    const execution = compactionExecution();
    if (execution.kind !== "session-compaction") throw new Error("Expected compaction fixture.");
    execution.preparation.isSplitTurn = true;
    execution.preparation.turnPrefixMessages = [userMessage("PRIVATE_SPLIT_PREFIX")];
    const request = await workerRequest(await temporaryDirectory(), {
      execution,
      capabilities: [],
    });

    const result = await new AgentWorkerClient({
      environment: { PI_AGENT_ROUTER_TEST_MODE: "deterministic" },
    }).runAttempt(request);

    expect(result).toMatchObject({ status: "succeeded", cleanup: { ok: true } });
    expect(JSON.stringify(result.result)).toContain("**Turn Context (split turn):**");
    expect(JSON.stringify(result.result).match(/WORKER_COMPLETION_OK/g)).toHaveLength(2);
  }, 20_000);

  it("returns Pi's compatible no-content branch summary without provider inference", async () => {
    const execution = treeSummaryExecution();
    if (execution.kind !== "session-tree-summary") throw new Error("Expected tree fixture.");
    execution.entries = [{ type: "label", id: "entry:label-only" }];
    const request = await workerRequest(await temporaryDirectory(), {
      execution,
      capabilities: [],
    });

    const result = await new AgentWorkerClient({
      environment: { PI_AGENT_ROUTER_TEST_MODE: "deterministic" },
    }).runAttempt(request);

    expect(result).toMatchObject({
      status: "succeeded",
      result: { summary: "No content to summarize", readFiles: [], modifiedFiles: [] },
      cleanup: { ok: true },
    });
  }, 20_000);

  it("rejects malformed private summary preparation before spawning", async () => {
    const execution = compactionExecution();
    if (execution.kind !== "session-compaction") throw new Error("Expected compaction fixture.");
    execution.preparation.fileOps.read = [42 as unknown as string];
    const request = await workerRequest(await temporaryDirectory(), {
      execution,
      capabilities: [],
    });

    expect(() => assertValidWorkerAttemptRequest(request)).toThrow(
      "Worker attempt request is malformed or exceeds its declared capability count.",
    );
  });

  it("rejects an oversized private run payload before spawning", async () => {
    const request = await workerRequest(await temporaryDirectory());
    if (request.capsule.execution.kind !== "agent") throw new Error("Expected Agent fixture.");
    request.capsule.execution.prompt = "x".repeat(request.capsule.limits.maxRunPayloadBytes);

    await expect(faultClient("").runAttempt(request)).rejects.toMatchObject({
      code: "payload_too_large",
    });
  }, 20_000);

  it("does not invoke a closure after its job is no longer active", async () => {
    const observed: unknown[] = [];
    const request = await workerRequest(await temporaryDirectory(), {
      capabilities: [echoCapability(observed)],
    });
    request.isActive = () => false;

    await expect(
      new AgentWorkerClient({
        environment: { PI_AGENT_ROUTER_TEST_MODE: "deterministic" },
      }).runAttempt(request),
    ).rejects.toMatchObject({ code: "capability_revoked" });
    expect(observed).toEqual([]);
  }, 20_000);

  it("fails the attempt when a parent capability result exceeds its bound", async () => {
    const request = await workerRequest(await temporaryDirectory(), {
      capabilities: [echoCapability([], "x".repeat(1_048_576))],
    });

    await expect(
      new AgentWorkerClient({
        environment: { PI_AGENT_ROUTER_TEST_MODE: "deterministic" },
      }).runAttempt(request),
    ).rejects.toMatchObject({ code: "frame_too_large" });
  }, 20_000);

  it("rejects malformed identity before spawning", async () => {
    const request = await workerRequest(await temporaryDirectory());
    request.identity.jobId = "";

    await expect(faultClient("").runAttempt(request)).rejects.toMatchObject({
      code: "invalid_protocol",
    });
  }, 20_000);

  it("rejects duplicate capability ids and names before spawning", async () => {
    const first = echoCapability();
    const second = { ...echoCapability(), capabilityId: first.capabilityId };
    const request = await workerRequest(await temporaryDirectory(), {
      capabilities: [first, second],
    });

    await expect(faultClient("").runAttempt(request)).rejects.toMatchObject({
      code: "invalid_protocol",
    });
  }, 20_000);
});
