import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, readFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import {
  DefaultPackageManager,
  type PackageSource,
  type PathMetadata,
  type ResolvedResource,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { ComplianceConfig } from "../config/schema.js";
import { scanComplianceSource } from "./scanner.js";
import type {
  ComplianceExtensionFilter,
  ComplianceFinding,
  ComplianceSettingsBinding,
  ComplianceSourceBinding,
  ComplianceSourceType,
} from "./schema.js";

const execFileAsync = promisify(execFile);
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"] as const;
const RESOLUTION_EXTENSIONS = [...SOURCE_EXTENSIONS, ".json"] as const;

interface RelevantSettings {
  packages: PackageSource[];
  extensions: string[];
}

interface SourceGroup {
  source: string;
  scope: "user" | "project";
  sourceType: ComplianceSourceType;
  root: string;
  extensionFilter: ComplianceExtensionFilter;
  extensions: Set<string>;
}

export interface ActiveComplianceInventory {
  settings: ComplianceSettingsBinding;
  sources: ComplianceSourceBinding[];
}

export interface AuditActiveComplianceOptions {
  cwd: string;
  agentDir: string;
  compliance: ComplianceConfig;
  projectTrusted?: boolean | undefined;
}

export class ComplianceInventoryError extends Error {
  readonly code: string;
  readonly path?: string | undefined;

  constructor(code: string, message: string, path?: string) {
    super(message);
    this.name = "ComplianceInventoryError";
    this.code = code;
    this.path = path;
  }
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

function hashValue(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

function toPosix(value: string): string {
  return value.split(sep).join("/");
}

function relevantPackage(entry: PackageSource): PackageSource {
  if (typeof entry === "string") return entry;
  return {
    source: entry.source,
    ...(entry.autoload === undefined ? {} : { autoload: entry.autoload }),
    ...(entry.extensions === undefined ? {} : { extensions: [...entry.extensions] }),
  };
}

function settingsSubset(value: {
  packages?: PackageSource[] | undefined;
  extensions?: string[] | undefined;
}): RelevantSettings {
  return {
    packages: (value.packages ?? []).map(relevantPackage),
    extensions: [...(value.extensions ?? [])],
  };
}

function packageSource(entry: PackageSource): string {
  return typeof entry === "string" ? entry : entry.source;
}

function filterFor(
  metadata: PathMetadata,
  global: RelevantSettings,
  project: RelevantSettings,
): ComplianceExtensionFilter {
  const scoped = metadata.scope === "project" ? project : global;
  if (metadata.origin === "top-level") {
    return { mode: "top-level", patterns: [...scoped.extensions] };
  }
  const configured = scoped.packages.find((entry) => packageSource(entry) === metadata.source);
  if (!configured || typeof configured === "string") return { mode: "default", patterns: [] };
  if (configured.autoload === false) {
    return { mode: "delta", patterns: [...(configured.extensions ?? [])] };
  }
  if (configured.extensions !== undefined) {
    return { mode: "include", patterns: [...configured.extensions] };
  }
  return { mode: "default", patterns: [] };
}

function inferSourceType(source: string): ComplianceSourceType {
  if (source === "auto") return "auto";
  if (source.startsWith("npm:")) return "npm";
  if (/^(?:git:|git\+|github:|https?:\/\/|ssh:\/\/|git@)/i.test(source)) return "git";
  return "local";
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function canonicalPath(path: string): Promise<string> {
  return realpath(path).catch(() => resolve(path));
}

function isWithin(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

async function nearestPackageRoot(entry: string, boundary?: string): Promise<string> {
  let current = dirname(entry);
  const stop = boundary ? resolve(boundary) : undefined;
  while (true) {
    if (await exists(join(current, "package.json"))) return current;
    if (stop && resolve(current) === stop) return dirname(entry);
    const parent = dirname(current);
    if (parent === current) return dirname(entry);
    current = parent;
  }
}

async function groupRoot(resource: ResolvedResource): Promise<string> {
  if (resource.metadata.origin === "package" && resource.metadata.baseDir) {
    return canonicalPath(resource.metadata.baseDir);
  }
  const root = await nearestPackageRoot(resource.path, resource.metadata.baseDir);
  return canonicalPath(root);
}

async function resolveImportedFile(
  specifier: string,
  importer: string,
): Promise<string | undefined> {
  if (!specifier.startsWith(".") && !isAbsolute(specifier)) return undefined;
  const clean = specifier.split(/[?#]/, 1)[0] ?? specifier;
  const base = isAbsolute(clean) ? clean : resolve(dirname(importer), clean);
  const candidates = [base];
  if (extname(base)) {
    const withoutExtension = base.slice(0, -extname(base).length);
    for (const extension of RESOLUTION_EXTENSIONS)
      candidates.push(`${withoutExtension}${extension}`);
  } else {
    for (const extension of RESOLUTION_EXTENSIONS) candidates.push(`${base}${extension}`);
    for (const extension of RESOLUTION_EXTENSIONS) candidates.push(join(base, `index${extension}`));
  }
  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return canonicalPath(candidate);
    } catch {
      // Try the next Node/TypeScript source candidate.
    }
  }
  return undefined;
}

async function packageMetadata(root: string): Promise<{ version: string; packageJson?: string }> {
  const packageJson = join(root, "package.json");
  try {
    const parsed = JSON.parse(await readFile(packageJson, "utf8")) as { version?: unknown };
    return {
      version:
        typeof parsed.version === "string" && parsed.version.length > 0
          ? parsed.version
          : "unversioned",
      packageJson,
    };
  } catch {
    return { version: "unversioned" };
  }
}

async function gitRevision(root: string): Promise<string | undefined> {
  try {
    const result = await execFileAsync("git", ["-C", root, "rev-parse", "HEAD"], {
      timeout: 5_000,
      windowsHide: true,
    });
    const revision = result.stdout.trim().toLowerCase();
    return /^[0-9a-f]{40,64}$/.test(revision) ? `git:${revision}` : undefined;
  } catch {
    return undefined;
  }
}

function consumeSourceBudget(
  budget: { files: number; bytes: number },
  compliance: ComplianceConfig,
  bytes: number,
  path: string,
): void {
  budget.files += 1;
  budget.bytes += bytes;
  if (budget.files <= compliance.maxSourceFiles && budget.bytes <= compliance.maxSourceBytes)
    return;
  throw new ComplianceInventoryError(
    "compliance_source_limit_exceeded",
    `Compliance source inventory exceeded ${compliance.maxSourceFiles} files or ${compliance.maxSourceBytes} bytes.`,
    path,
  );
}

async function readRelevantFile(
  group: SourceGroup,
  current: string,
  budget: { files: number; bytes: number },
  compliance: ComplianceConfig,
): Promise<{
  file: ComplianceSourceBinding["files"][number];
  findings: ComplianceFinding[];
  imports: string[];
}> {
  if (!isWithin(group.root, current)) {
    throw new ComplianceInventoryError(
      "compliance_source_escape",
      `Active extension source '${current}' escapes attested root '${group.root}'.`,
      current,
    );
  }
  const contents = await readFile(current);
  consumeSourceBudget(budget, compliance, contents.byteLength, current);
  const relativePath = toPosix(relative(group.root, current)) || "package.json";
  const file = {
    path: relativePath,
    sha256: createHash("sha256").update(contents).digest("hex"),
    bytes: contents.byteLength,
  };
  if (!SOURCE_EXTENSIONS.includes(extname(current) as (typeof SOURCE_EXTENSIONS)[number])) {
    return { file, findings: [], imports: [] };
  }
  const scan = scanComplianceSource(contents.toString("utf8"), relativePath);
  const resolved = await Promise.all(
    scan.moduleSpecifiers.map((specifier) => resolveImportedFile(specifier, current)),
  );
  return {
    file,
    findings: scan.findings,
    imports: resolved.filter((path): path is string => path !== undefined),
  };
}

async function collectRelevantSource(
  group: SourceGroup,
  packageJson: string | undefined,
  budget: { files: number; bytes: number },
  compliance: ComplianceConfig,
): Promise<{
  files: ComplianceSourceBinding["files"];
  findings: ComplianceFinding[];
}> {
  const queue = [...group.extensions, ...(packageJson ? [packageJson] : [])];
  const visited = new Set<string>();
  const files: ComplianceSourceBinding["files"] = [];
  const findings: ComplianceFinding[] = [];
  while (queue.length > 0) {
    const current = await canonicalPath(queue.shift() ?? group.root);
    if (visited.has(current)) continue;
    visited.add(current);
    const relevant = await readRelevantFile(group, current, budget, compliance);
    files.push(relevant.file);
    findings.push(...relevant.findings);
    queue.push(...relevant.imports);
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  findings.sort(
    (left, right) =>
      left.file.localeCompare(right.file) ||
      left.line - right.line ||
      left.api.localeCompare(right.api),
  );
  return { files, findings };
}

async function collectSourceBinding(
  group: SourceGroup,
  budget: { files: number; bytes: number },
  compliance: ComplianceConfig,
): Promise<ComplianceSourceBinding> {
  const metadata = await packageMetadata(group.root);
  const { files, findings } = await collectRelevantSource(
    group,
    metadata.packageJson,
    budget,
    compliance,
  );
  const activeExtensions = [...group.extensions]
    .map((entry) => toPosix(relative(group.root, entry)))
    .sort((left, right) => left.localeCompare(right));
  const sourceHash = hashValue(files);
  const revision =
    (await gitRevision(group.root)) ??
    (group.sourceType === "npm" ? `npm:${metadata.version}` : `content-sha256:${sourceHash}`);
  const sourceId = hashValue({
    source: group.source,
    scope: group.scope,
    sourceType: group.sourceType,
    resolvedPath: group.root,
  });
  return {
    sourceId,
    source: group.source,
    scope: group.scope,
    sourceType: group.sourceType,
    resolvedPath: group.root,
    version: metadata.version,
    revision,
    extensionFilter: group.extensionFilter,
    activeExtensions,
    files,
    sourceHash,
    findings,
  };
}

function settingsBinding(
  cwd: string,
  agentDir: string,
  projectTrusted: boolean,
  global: RelevantSettings,
  project: RelevantSettings,
): ComplianceSettingsBinding {
  const globalPath = resolve(agentDir, "settings.json");
  const projectPath = resolve(cwd, ".pi", "settings.json");
  return {
    hash: hashValue({ global, project, projectTrusted }),
    globalPath,
    projectPath,
    globalBackupPath: `${globalPath}.last-compliant.bak`,
    projectBackupPath: `${projectPath}.last-compliant.bak`,
    projectTrusted,
  };
}

function loadComplianceSettings(options: AuditActiveComplianceOptions): {
  projectTrusted: boolean;
  settingsManager: SettingsManager;
  global: RelevantSettings;
  project: RelevantSettings;
} {
  const projectTrusted = options.projectTrusted ?? true;
  const settingsManager = SettingsManager.create(options.cwd, options.agentDir, { projectTrusted });
  const settingsErrors = settingsManager.drainErrors();
  if (settingsErrors.length > 0) {
    throw new ComplianceInventoryError(
      "compliance_settings_invalid",
      settingsErrors.map(({ scope, error }) => `${scope}: ${error.message}`).join("; "),
    );
  }
  return {
    projectTrusted,
    settingsManager,
    global: settingsSubset(settingsManager.getGlobalSettings()),
    project: settingsSubset(settingsManager.getProjectSettings()),
  };
}

async function expandExtensionResource(resource: ResolvedResource): Promise<ResolvedResource[]> {
  if ((await stat(resource.path)).isFile()) return [resource];
  const candidates: string[] = [];
  try {
    const manifest = JSON.parse(await readFile(join(resource.path, "package.json"), "utf8")) as {
      pi?: { extensions?: unknown } | undefined;
    };
    if (Array.isArray(manifest.pi?.extensions)) {
      for (const entry of manifest.pi.extensions) {
        if (typeof entry === "string") candidates.push(resolve(resource.path, entry));
      }
    }
  } catch {
    // Pi also falls back to a root index when no usable package manifest exists.
  }
  if (candidates.length === 0) {
    candidates.push(join(resource.path, "index.ts"), join(resource.path, "index.js"));
  }
  const entries: ResolvedResource[] = [];
  for (const path of candidates) {
    if (await exists(path)) entries.push({ ...resource, path });
  }
  if (entries.length > 0) return entries;
  throw new ComplianceInventoryError(
    "compliance_extension_entry_unresolved",
    `Active extension directory '${resource.path}' has no resolvable Pi extension entry point.`,
    resource.path,
  );
}

async function resolveEnabledExtensions(
  options: AuditActiveComplianceOptions,
  settingsManager: SettingsManager,
): Promise<ResolvedResource[]> {
  const packageManager = new DefaultPackageManager({
    cwd: options.cwd,
    agentDir: options.agentDir,
    settingsManager,
  });
  try {
    const resolved = await packageManager.resolve(async () => "error");
    const active = resolved.extensions.filter((entry) => entry.enabled);
    return (await Promise.all(active.map(expandExtensionResource))).flat();
  } catch (error) {
    throw new ComplianceInventoryError(
      "compliance_source_unresolved",
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function addSourceGroup(
  groups: Map<string, SourceGroup>,
  extension: ResolvedResource,
  global: RelevantSettings,
  project: RelevantSettings,
): Promise<void> {
  const path = await canonicalPath(extension.path);
  const root = await groupRoot({ ...extension, path });
  const extensionFilter = filterFor(extension.metadata, global, project);
  const sourceType = inferSourceType(extension.metadata.source);
  const key = hashValue({
    source: extension.metadata.source,
    scope: extension.metadata.scope,
    sourceType,
    root,
    extensionFilter,
  });
  const existing = groups.get(key);
  if (existing) {
    existing.extensions.add(path);
    return;
  }
  groups.set(key, {
    source: extension.metadata.source,
    scope: extension.metadata.scope === "project" ? "project" : "user",
    sourceType,
    root,
    extensionFilter,
    extensions: new Set([path]),
  });
}

async function groupActiveSources(
  extensions: ResolvedResource[],
  global: RelevantSettings,
  project: RelevantSettings,
): Promise<SourceGroup[]> {
  const groups = new Map<string, SourceGroup>();
  await Promise.all(
    extensions.map((extension) => addSourceGroup(groups, extension, global, project)),
  );
  return [...groups.values()].sort((left, right) => left.root.localeCompare(right.root));
}

async function collectSourceBindings(
  groups: SourceGroup[],
  compliance: ComplianceConfig,
): Promise<ComplianceSourceBinding[]> {
  const budget = { files: 0, bytes: 0 };
  const sources = await Promise.all(
    groups.map((group) => collectSourceBinding(group, budget, compliance)),
  );
  return sources.sort((left, right) => left.sourceId.localeCompare(right.sourceId));
}

export async function auditActiveComplianceSources(
  options: AuditActiveComplianceOptions,
): Promise<ActiveComplianceInventory> {
  const { projectTrusted, settingsManager, global, project } = loadComplianceSettings(options);
  const extensions = await resolveEnabledExtensions(options, settingsManager);
  const groups = await groupActiveSources(extensions, global, project);
  return {
    settings: settingsBinding(options.cwd, options.agentDir, projectTrusted, global, project),
    sources: await collectSourceBindings(groups, options.compliance),
  };
}
