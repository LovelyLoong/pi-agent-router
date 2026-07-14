import { createHash } from "node:crypto";
import type { ComplianceFinding } from "./schema.js";

interface Token {
  kind: "identifier" | "string" | "punctuation";
  value: string;
  start: number;
}

interface KnownModule {
  family: "coding-agent" | "agent-core" | "pi-ai";
  specifier: string;
}

export interface ComplianceSourceScan {
  findings: ComplianceFinding[];
  moduleSpecifiers: string[];
}

const CALL_RULES: Record<
  KnownModule["family"],
  ReadonlyMap<string, ComplianceFinding["ruleId"]>
> = {
  "coding-agent": new Map([
    ["createAgentSession", "pi-agent-session-create"],
    ["createAgentSessionFromServices", "pi-agent-session-create"],
    ["createAgentSessionRuntime", "pi-agent-session-create"],
    ["AgentSession", "pi-agent-session-constructor"],
  ]),
  "agent-core": new Map([["Agent", "pi-agent-core-constructor"]]),
  "pi-ai": new Map([
    ["complete", "pi-ai-completion"],
    ["completeSimple", "pi-ai-completion"],
    ["streamSimple", "pi-ai-completion"],
  ]),
};

function readString(source: string, start: number): { token: Token; next: number } {
  const quote = source[start] ?? '"';
  let value = "";
  let index = start + 1;
  while (index < source.length) {
    const current = source[index] ?? "";
    if (current === quote) {
      return { token: { kind: "string", value, start }, next: index + 1 };
    }
    if (current === "\\" && index + 1 < source.length) {
      value += source[index + 1] ?? "";
      index += 2;
      continue;
    }
    value += current;
    index += 1;
  }
  return { token: { kind: "string", value, start }, next: source.length };
}

function commentEnd(source: string, start: number): number | undefined {
  if (source[start] !== "/") return undefined;
  if (source[start + 1] === "/") {
    const end = source.indexOf("\n", start + 2);
    return end < 0 ? source.length : end;
  }
  if (source[start + 1] !== "*") return undefined;
  const end = source.indexOf("*/", start + 2);
  return end < 0 ? source.length : end + 2;
}

function templateEnd(source: string, start: number): number {
  const end = source.indexOf("`", start + 1);
  return end < 0 ? source.length : end + 1;
}

function identifierEnd(source: string, start: number): number {
  let end = start + 1;
  while (end < source.length && /[A-Za-z0-9_$]/.test(source[end] ?? "")) end += 1;
  return end;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const current = source[index] ?? "";
    if (/\s/.test(current)) {
      index += 1;
      continue;
    }
    const afterComment = commentEnd(source, index);
    if (afterComment !== undefined) {
      index = afterComment;
      continue;
    }
    if (current === '"' || current === "'") {
      const read = readString(source, index);
      tokens.push(read.token);
      index = read.next;
      continue;
    }
    if (current === "`") {
      index = templateEnd(source, index);
      continue;
    }
    if (/[A-Za-z_$]/.test(current)) {
      const end = identifierEnd(source, index);
      tokens.push({ kind: "identifier", value: source.slice(index, end), start: index });
      index = end;
      continue;
    }
    tokens.push({ kind: "punctuation", value: current, start: index });
    index += 1;
  }
  return tokens;
}

function knownModule(specifier: string): KnownModule | undefined {
  const normalized = specifier.toLowerCase();
  if (/(^|\/)pi-coding-agent(?:\/|$)/.test(normalized)) {
    return { family: "coding-agent", specifier };
  }
  if (/(^|\/)pi-agent-core(?:\/|$)/.test(normalized)) {
    return { family: "agent-core", specifier };
  }
  if (/(^|\/)pi-ai(?:\/|$)/.test(normalized)) {
    return { family: "pi-ai", specifier };
  }
  return undefined;
}

function declarationEnd(tokens: Token[], start: number): number {
  for (let index = start; index < tokens.length; index += 1) {
    if (tokens[index]?.value === ";") return index;
  }
  return Math.min(tokens.length, start + 200);
}

function importSpecifier(
  tokens: Token[],
  index: number,
): { specifier: string; end: number } | undefined {
  const next = tokens[index + 1];
  if (next?.kind === "string") return { specifier: next.value, end: index + 1 };
  if (next?.value === "(" && tokens[index + 2]?.kind === "string") {
    return { specifier: tokens[index + 2]?.value ?? "", end: index + 2 };
  }
  const end = declarationEnd(tokens, index + 1);
  for (let cursor = index + 1; cursor < end; cursor += 1) {
    if (tokens[cursor]?.value === "from" && tokens[cursor + 1]?.kind === "string") {
      return { specifier: tokens[cursor + 1]?.value ?? "", end: cursor + 1 };
    }
  }
  return undefined;
}

function exportSpecifier(
  tokens: Token[],
  index: number,
): { specifier: string; end: number } | undefined {
  const end = declarationEnd(tokens, index + 1);
  for (let cursor = index + 1; cursor < end; cursor += 1) {
    if (tokens[cursor]?.value === "from" && tokens[cursor + 1]?.kind === "string") {
      return { specifier: tokens[cursor + 1]?.value ?? "", end: cursor + 1 };
    }
  }
  return undefined;
}

function importedBindings(
  tokens: Token[],
  importIndex: number,
  sourceTokenIndex: number,
  family: KnownModule["family"],
): { direct: Map<string, string>; namespaces: Set<string> } {
  const direct = new Map<string, string>();
  const namespaces = new Set<string>();
  const rules = CALL_RULES[family];
  for (let index = importIndex + 1; index < sourceTokenIndex; index += 1) {
    const token = tokens[index];
    if (token?.value === "*" && tokens[index + 1]?.value === "as") {
      const local = tokens[index + 2];
      if (local?.kind === "identifier") namespaces.add(local.value);
      continue;
    }
    if (token?.kind !== "identifier" || !rules.has(token.value)) continue;
    const imported = token.value;
    const local = tokens[index + 1]?.value === "as" ? tokens[index + 2]?.value : imported;
    if (local) direct.set(local, imported);
  }
  return { direct, namespaces };
}

function requiredBindings(
  tokens: Token[],
  requireIndex: number,
  family: KnownModule["family"],
): { direct: Map<string, string>; namespaces: Set<string> } {
  const direct = new Map<string, string>();
  const namespaces = new Set<string>();
  const rules = CALL_RULES[family];
  if (tokens[requireIndex - 1]?.value !== "=") return { direct, namespaces };
  const assigned = tokens[requireIndex - 2];
  if (assigned?.kind === "identifier") {
    namespaces.add(assigned.value);
    return { direct, namespaces };
  }
  if (assigned?.value !== "}") return { direct, namespaces };
  let start = requireIndex - 3;
  while (start >= 0 && tokens[start]?.value !== "{") start -= 1;
  for (let index = start + 1; index < requireIndex - 2; index += 1) {
    const imported = tokens[index];
    if (imported?.kind !== "identifier" || !rules.has(imported.value)) continue;
    const local = tokens[index + 1]?.value === ":" ? tokens[index + 2]?.value : imported.value;
    if (local) direct.set(local, imported.value);
  }
  return { direct, namespaces };
}

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (source.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

function finding(
  ruleId: ComplianceFinding["ruleId"],
  api: string,
  file: string,
  source: string,
  offset: number,
): ComplianceFinding {
  const line = lineAt(source, offset);
  return {
    ruleId,
    api,
    file,
    line,
    matchHash: createHash("sha256")
      .update(`${ruleId}\0${api}\0${file}\0${line}\0${offset}`)
      .digest("hex"),
  };
}

interface ScanContext {
  tokens: Token[];
  source: string;
  file: string;
}

function scanImportedCalls(
  context: ScanContext,
  family: KnownModule["family"],
  direct: Map<string, string>,
  namespaces: Set<string>,
): ComplianceFinding[] {
  const findings: ComplianceFinding[] = [];
  const rules = CALL_RULES[family];
  for (let index = 0; index < context.tokens.length; index += 1) {
    const token = context.tokens[index];
    if (!token) continue;
    const imported = direct.get(token.value);
    if (imported && context.tokens[index + 1]?.value === "(") {
      const ruleId = rules.get(imported);
      if (ruleId) {
        findings.push(finding(ruleId, imported, context.file, context.source, token.start));
      }
    }
    if (!namespaces.has(token.value) || context.tokens[index + 1]?.value !== ".") continue;
    const member = context.tokens[index + 2];
    if (!member || context.tokens[index + 3]?.value !== "(") continue;
    const ruleId = rules.get(member.value);
    if (ruleId) {
      findings.push(finding(ruleId, member.value, context.file, context.source, member.start));
    }
  }
  return findings;
}

interface ModuleScanState {
  moduleSpecifiers: Set<string>;
  findings: ComplianceFinding[];
  directByFamily: Map<KnownModule["family"], Map<string, string>>;
  namespacesByFamily: Map<KnownModule["family"], Set<string>>;
}

interface ModuleReference {
  kind: "import" | "export" | "require";
  index: number;
  resolved: { specifier: string; end: number };
}

function moduleReference(tokens: Token[], index: number): ModuleReference | undefined {
  const token = tokens[index];
  if (token?.value === "import") {
    const resolved = importSpecifier(tokens, index);
    return resolved ? { kind: "import", index, resolved } : undefined;
  }
  if (token?.value === "export") {
    const resolved = exportSpecifier(tokens, index);
    return resolved ? { kind: "export", index, resolved } : undefined;
  }
  if (token?.value !== "require" || tokens[index + 1]?.value !== "(") return undefined;
  const sourceToken = tokens[index + 2];
  return sourceToken?.kind === "string"
    ? { kind: "require", index, resolved: { specifier: sourceToken.value, end: index + 2 } }
    : undefined;
}

function mergeBindings(
  state: ModuleScanState,
  family: KnownModule["family"],
  bindings: { direct: Map<string, string>; namespaces: Set<string> },
): void {
  const direct = state.directByFamily.get(family) ?? new Map<string, string>();
  const namespaces = state.namespacesByFamily.get(family) ?? new Set<string>();
  for (const [local, imported] of bindings.direct) direct.set(local, imported);
  for (const namespace of bindings.namespaces) namespaces.add(namespace);
  state.directByFamily.set(family, direct);
  state.namespacesByFamily.set(family, namespaces);
}

function recordRequireMember(
  state: ModuleScanState,
  context: ScanContext,
  reference: ModuleReference,
  known: KnownModule,
): void {
  const member = context.tokens[reference.resolved.end + 3];
  if (
    context.tokens[reference.resolved.end + 1]?.value !== ")" ||
    context.tokens[reference.resolved.end + 2]?.value !== "." ||
    member?.kind !== "identifier" ||
    context.tokens[reference.resolved.end + 4]?.value !== "("
  ) {
    return;
  }
  const ruleId = CALL_RULES[known.family].get(member.value);
  if (ruleId) {
    state.findings.push(finding(ruleId, member.value, context.file, context.source, member.start));
  }
}

function recordKnownReference(
  state: ModuleScanState,
  context: ScanContext,
  reference: ModuleReference,
  known: KnownModule,
): void {
  if (reference.kind === "import" && context.tokens[reference.index + 1]?.value === "(") {
    state.findings.push(
      finding(
        "pi-dispatch-dynamic-import",
        reference.resolved.specifier,
        context.file,
        context.source,
        context.tokens[reference.index]?.start ?? 0,
      ),
    );
    return;
  }
  if (reference.kind === "import") {
    mergeBindings(
      state,
      known.family,
      importedBindings(context.tokens, reference.index, reference.resolved.end, known.family),
    );
    return;
  }
  if (reference.kind !== "require") return;
  mergeBindings(
    state,
    known.family,
    requiredBindings(context.tokens, reference.index, known.family),
  );
  recordRequireMember(state, context, reference, known);
}

function collectModuleState(context: ScanContext): ModuleScanState {
  const state: ModuleScanState = {
    moduleSpecifiers: new Set(),
    findings: [],
    directByFamily: new Map(),
    namespacesByFamily: new Map(),
  };
  for (let index = 0; index < context.tokens.length; index += 1) {
    const reference = moduleReference(context.tokens, index);
    if (!reference) continue;
    state.moduleSpecifiers.add(reference.resolved.specifier);
    const known = knownModule(reference.resolved.specifier);
    if (known) recordKnownReference(state, context, reference, known);
  }
  return state;
}

export function scanComplianceSource(source: string, file: string): ComplianceSourceScan {
  const context = { tokens: tokenize(source), source, file };
  const state = collectModuleState(context);
  for (const family of ["coding-agent", "agent-core", "pi-ai"] as const) {
    state.findings.push(
      ...scanImportedCalls(
        context,
        family,
        state.directByFamily.get(family) ?? new Map(),
        state.namespacesByFamily.get(family) ?? new Set(),
      ),
    );
  }
  const unique = new Map(state.findings.map((item) => [`${item.ruleId}:${item.matchHash}`, item]));
  return {
    findings: [...unique.values()].sort(
      (left, right) => left.file.localeCompare(right.file) || left.line - right.line,
    ),
    moduleSpecifiers: [...state.moduleSpecifiers].sort((left, right) => left.localeCompare(right)),
  };
}
