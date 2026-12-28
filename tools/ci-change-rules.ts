/** @file CI 变更路径归类规则表：最高优先级全量路径、纯文档白名单与各业务子域触发映射。 */
import type { CiChangeScope } from "./ci-change-scope.ts";

/** 单条路径归类规则（顺序敏感：特例在前，通配在后）。 */
export interface ScopeRule {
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

/** 公共基础设施与可执行安装包母版路径（任一命中即最高优先级 Fail-closed 强制全量）。 */
export const FORCE_ALL_PATTERNS: readonly RegExp[] = [
  /^\.github\/workflows\//,
  /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|tsconfig\.base\.json)$/,
  /^(?:tools|apps\/desktop\/tools)\//,
  /^apps\/desktop\/references\/tauri-nsis-[^/]+\//,
];

/** 纯文档与协作模板白名单（仅运行前置 repo-guard，严禁包含可执行脚本或模板目录）。 */
export const PURE_DOC_PATTERNS: readonly RegExp[] = [
  /^(?:README|CONTRIBUTING|SECURITY|AGENTS|CHANGELOG)\.md$/i,
  /^LICENSE$/i,
  /^(?:docs|apps\/desktop\/docs)\/.+\.(?:md|txt|png|webp|jpg|jpeg|gif|svg|pdf)$/i,
  /^apps\/desktop\/references\/.+\.md$/i,
  /^(?:crates|probes|packages)\/[^/]+\/README\.md$/i,
  /^apps\/desktop\/src-tauri\/(?:app-)?config-guide\.md$/i,
  /^\.github\/(?:ISSUE_TEMPLATE\/.+\.(?:md|yml|yaml)|PULL_REQUEST_TEMPLATE\.md|CODEOWNERS)$/i,
  /^\.(?:gitignore|gitattributes)$/,
];

/** 业务与内核路径规则表。 */
export const DOMAIN_RULES: readonly ScopeRule[] = [
  {
    match: /^packages\/asset-extractor\/unpacker-rs\//,
    reason: "解包器 Rust",
    flags: { runRustProbes: true },
  },
  {
    match: /^packages\/asset-extractor\//,
    reason: "离线提取台前端",
    flags: { runFrontend: true },
  },
  {
    match: /^packages\/(?:logger|ui|game-assets|stage3d)\//,
    reason: "运行态子包",
    flags: { runFrontend: true, runDesktop: true },
  },
  {
    match: /^apps\/desktop\/public\/assets\/pets\/[^/]+-3d\//,
    reason: "内置或扩展 3D 桌崽打包资源",
    flags: { runFrontend: true, runDesktop: true, runRustDesktopNative: true },
  },
  {
    match:
      /^(?:apps\/desktop\/(?:src|tests|public)\/|apps\/desktop\/(?:index\.html|package\.json|vite\.config\.[^/]+|vitest\.[^/]+|tsconfig[^/]*\.json|eslint\.config\.[^/]+|prettier\.config\.[^/]+)$)/,
    reason: "桌面端前端与测试",
    flags: { runFrontend: true, runDesktop: true },
  },
  {
    match: /^crates\/multi-launch\//,
    reason: "多开核心库",
    flags: { runRustMultiLaunch: true, runRustDesktopNative: true },
  },
  {
    match: /^crates\/live-reader\//,
    reason: "只读读取器（联动桌面跨层打包一致性测试）",
    flags: {
      runDesktop: true,
      runRustReader: true,
      runRustDesktopNative: true,
    },
  },
  {
    match: /^apps\/desktop\/src-tauri\/tauri(?:\.test)?\.conf\.json$/,
    reason: "Tauri 应用配置（被前端 TS 类型与桌面跨层单测静态导入）",
    flags: { runFrontend: true, runDesktop: true, runRustDesktopNative: true },
  },
  {
    match:
      /^apps\/desktop\/src-tauri\/(?:windows\/|capabilities\/|Cargo\.(?:toml|lock)$|updater\.pub$|src\/reader\/reader_paths\.rs$)/,
    reason: "Tauri 安装钩子、窗口权限、依赖清单、更新公钥或读取器路径契约",
    flags: { runDesktop: true, runRustDesktopNative: true },
  },
  {
    match: /^apps\/desktop\/src-tauri\//,
    reason: "Tauri 原生桌面壳",
    flags: { runRustDesktopNative: true },
  },
  {
    match: /^probes\//,
    reason: "独立探针",
    flags: { runRustProbes: true },
  },
];
