/** @file 按变更文件路径精准判定 CI 需要运行的检查域（Fail-closed：公共基建或未归类路径一律全量执行）。 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** CI 各检查域与 Rust 子模块执行开关。 */
export interface CiChangeScope {
  /** 是否执行前端静态、五子包覆盖率与前端源码构建。 */
  readonly runFrontend: boolean;
  /** 是否执行桌面端全量单测与覆盖率。 */
  readonly runDesktop: boolean;
  /** 是否启动 Rust 原生内核、读取器与探针作业。 */
  readonly runRust: boolean;
  /** 是否执行纯 Rust 多开核心库检查。 */
  readonly runRustMultiLaunch: boolean;
  /** 是否执行读取器构建、Python/Ruff 与模拟桥接检查。 */
  readonly runRustReader: boolean;
  /** 是否执行桌面端 Tauri 原生代码检查（未跑 reader 时需先 build:reader）。 */
  readonly runRustDesktopNative: boolean;
  /** 是否执行独立探针与解包器检查。 */
  readonly runRustProbes: boolean;
  /** 是否触发全量兜底。 */
  readonly forceAll: boolean;
  /** 命中归因摘要（便于 CI 日志审计）。 */
  readonly reasons: readonly string[];
}

/** 单条路径归类规则（顺序敏感：特例在前，通配在后）。 */
interface ScopeRule {
  readonly match: RegExp;
  readonly reason: string;
  readonly flags: Partial<
    Pick<
      CiChangeScope,
      | "runFrontend"
      | "runDesktop"
      | "runRustMultiLaunch"
      | "runRustReader"
      | "runRustDesktopNative"
      | "runRustProbes"
    >
  >;
}

/** 纯文档与协作模板白名单（仅运行前置 repo-guard，跳过 Windows 构建）。 */
const PURE_DOC_PATTERNS: readonly RegExp[] = [
  /^(?:README|CONTRIBUTING|SECURITY|AGENTS|CHANGELOG)\.md$/i,
  /^LICENSE$/i,
  /^(?:docs|apps\/desktop\/docs|apps\/desktop\/references)\//,
  /^(?:crates|probes|packages)\/[^/]+\/README\.md$/i,
  /^apps\/desktop\/src-tauri\/config-guide\.md$/i,
  /^\.github\/(?:ISSUE_TEMPLATE\/.+|PULL_REQUEST_TEMPLATE\.md|CODEOWNERS)$/,
  /^\.(?:gitignore|gitattributes)$/,
];

/** 公共基础设施路径（任一命中即 Fail-closed 强制全量）。 */
const FORCE_ALL_PATTERNS: readonly RegExp[] = [
  /^\.github\/workflows\//,
  /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|tsconfig\.base\.json)$/,
  /^(?:tools|apps\/desktop\/tools)\//,
];

/** 业务与内核路径规则表。 */
const DOMAIN_RULES: readonly ScopeRule[] = [
  { match: /^packages\/asset-extractor\/unpacker-rs\//, reason: "解包器 Rust", flags: { runRustProbes: true } },
  { match: /^packages\/asset-extractor\//, reason: "离线提取台前端", flags: { runFrontend: true } },
  { match: /^packages\/(?:logger|ui|game-assets|stage3d)\//, reason: "运行态子包", flags: { runFrontend: true, runDesktop: true } },
  { match: /^apps\/desktop\/public\/assets\/pets\/shiranui-3d\//, reason: "内置默认桌崽打包资源", flags: { runFrontend: true, runDesktop: true, runRustDesktopNative: true } },
  {
    match: /^(?:apps\/desktop\/(?:src|tests|public)\/|apps\/desktop\/(?:index\.html|package\.json|vite\.config\.[^/]+|vitest\.[^/]+|tsconfig[^/]*\.json|eslint\.config\.[^/]+|prettier\.config\.[^/]+)$)/,
    reason: "桌面端前端与测试",
    flags: { runFrontend: true, runDesktop: true },
  },
  { match: /^crates\/multi-launch\//, reason: "多开核心库", flags: { runRustMultiLaunch: true, runRustDesktopNative: true } },
  { match: /^crates\/live-reader\//, reason: "只读读取器", flags: { runRustReader: true, runRustDesktopNative: true } },
  { match: /^apps\/desktop\/src-tauri\//, reason: "Tauri 原生桌面壳", flags: { runRustDesktopNative: true } },
  { match: /^probes\//, reason: "独立探针", flags: { runRustProbes: true } },
];

/** 返回全量执行的门禁作用域。@param reason 触发全量原因。@returns 全量开关集合。 */
function buildFullScope(reason: string): CiChangeScope {
  return {
    runFrontend: true,
    runDesktop: true,
    runRust: true,
    runRustMultiLaunch: true,
    runRustReader: true,
    runRustDesktopNative: true,
    runRustProbes: true,
    forceAll: true,
    reasons: [reason],
  };
}

/**
 * 按变更文件列表计算 CI 执行域开关。
 * @param files 变更文件相对路径列表（支持 POSIX 与 Windows 分隔符）。
 * @param forceAll 是否外部显式要求全量运行（如定时巡检、手动触发或无 diff 基线）。
 * @returns 精确的计算结果。
 */
export function classifyChangedFiles(files: readonly string[], forceAll = false): CiChangeScope {
  if (forceAll) return buildFullScope("显式触发全量门禁");

  const state = {
    runFrontend: false,
    runDesktop: false,
    runRustMultiLaunch: false,
    runRustReader: false,
    runRustDesktopNative: false,
    runRustProbes: false,
  };
  const reasons = new Set<string>();

  for (const raw of files) {
    const file = raw.trim().replaceAll("\\", "/").replace(/^\.\//, "");
    if (!file) continue;
    if (PURE_DOC_PATTERNS.some((pattern) => pattern.test(file))) {
      reasons.add("文档/协作配置");
      continue;
    }
    if (FORCE_ALL_PATTERNS.some((pattern) => pattern.test(file))) {
      return buildFullScope(`公共基础设施变更：${file}`);
    }
    const matched = DOMAIN_RULES.find((rule) => rule.match.test(file));
    if (!matched) return buildFullScope(`未归类路径兜底全量：${file}`);
    Object.assign(state, {
      runFrontend: state.runFrontend || Boolean(matched.flags.runFrontend),
      runDesktop: state.runDesktop || Boolean(matched.flags.runDesktop),
      runRustMultiLaunch: state.runRustMultiLaunch || Boolean(matched.flags.runRustMultiLaunch),
      runRustReader: state.runRustReader || Boolean(matched.flags.runRustReader),
      runRustDesktopNative: state.runRustDesktopNative || Boolean(matched.flags.runRustDesktopNative),
      runRustProbes: state.runRustProbes || Boolean(matched.flags.runRustProbes),
    });
    reasons.add(matched.reason);
  }

  const runRust =
    state.runRustMultiLaunch || state.runRustReader || state.runRustDesktopNative || state.runRustProbes;
  return { ...state, runRust, forceAll: false, reasons: reasons.size > 0 ? [...reasons] : ["无文件变更"] };
}

/** 读取 CLI 具名参数值。@param args 命令行参数。@param flag 参数名。@returns 参数值或 undefined。 */
function readFlag(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

/** 采集 git diff 变更文件；无基线或命令失败时返回 null 以触发 Fail-closed 全量兜底。 */
function readGitChangedFiles(cwd: string, base: string | undefined, head: string, threeDot: boolean): readonly string[] | null {
  if (!base || /^0+$/.test(base)) return null;
  const range = threeDot ? `${base}...${head}` : `${base}..${head}`;
  try {
    const out = execFileSync("git", ["diff", "--name-only", "--no-renames", range], {
      cwd,
      encoding: "utf8",
      maxBuffer: 8 * 1024 ** 2,
    });
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    return null;
  }
}

if (import.meta.main) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const args = process.argv.slice(2);
  const explicitForce = args.includes("--force-all");
  const files = explicitForce
    ? []
    : readGitChangedFiles(root, readFlag(args, "--base"), readFlag(args, "--head") ?? "HEAD", !args.includes("--two-dot"));
  const scope = files === null ? buildFullScope("缺少有效 Git Diff 基线，触发安全全量兜底") : classifyChangedFiles(files, explicitForce);

  const outputPath = readFlag(args, "--github-output") ?? process.env.GITHUB_OUTPUT;
  if (outputPath) {
    const output = [
      `run_frontend=${scope.runFrontend}`,
      `run_desktop=${scope.runDesktop}`,
      `run_rust=${scope.runRust}`,
      `run_rust_multi_launch=${scope.runRustMultiLaunch}`,
      `run_rust_reader=${scope.runRustReader}`,
      `run_rust_desktop_native=${scope.runRustDesktopNative}`,
      `run_rust_probes=${scope.runRustProbes}`,
      `force_all=${scope.forceAll}`,
    ];
    appendFileSync(outputPath, `${output.join("\n")}\n`, "utf8");
  }
  console.info(JSON.stringify(scope, null, 2));
}
