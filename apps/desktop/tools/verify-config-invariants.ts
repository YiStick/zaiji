/** @file 校验单仓库关键配置与架构不变量：Tauri 标识、Vite 词法/结构热更新排除、子包依赖规范与多开纯 Rust 边界。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cargoTomlDependsOnTauri,
  extractViteOptimizeExclude,
  isRecord,
} from './verify-config-parsers.ts';

/** 单条配置或架构不变量违规记录。 */
export interface ConfigInvariantViolation {
  /** 涉及文件相对路径。 */
  readonly file: string;
  /** 违规原因。 */
  readonly reason: string;
}

const REQUIRED_OPTIMIZE_EXCLUDE = [
  '@zaiji/logger',
  '@zaiji/ui',
  '@zaiji/game-assets',
  '@zaiji/stage3d',
] as const;

const FORBIDDEN_PACKAGE_RUNTIME_DEPS = new Set(['react', 'react-dom', 'three']);

/** 读取并解析仓库内 JSON 文件，返回 unknown 边界。 */
function readJsonUnknown(absPath: string): unknown {
  return JSON.parse(readFileSync(absPath, 'utf8')) as unknown;
}

/**
 * 审计全仓配置与架构边界不变量。
 * @param root 仓库根目录绝对路径。
 * @param files 仓库文件相对路径列表。
 * @returns 违规清单。
 */
export function auditConfigInvariants(
  root: string,
  files: readonly string[],
): readonly ConfigInvariantViolation[] {
  const violations: ConfigInvariantViolation[] = [];
  const normalized = files.map((file) => file.replaceAll('\\', '/'));

  const tauriConfPath = 'apps/desktop/src-tauri/tauri.conf.json';
  const tauriRaw = readJsonUnknown(resolve(root, tauriConfPath));
  if (!isRecord(tauriRaw)) {
    violations.push({ file: tauriConfPath, reason: 'JSON 根节点必须是对象。' });
  } else {
    if (tauriRaw.identifier !== 'com.zaiji.desktop') {
      violations.push({
        file: tauriConfPath,
        reason: `identifier 必须保持 com.zaiji.desktop，当前为 ${String(tauriRaw.identifier)}。`,
      });
    }
    if (tauriRaw.mainBinaryName !== 'Zaiji') {
      violations.push({
        file: tauriConfPath,
        reason: `mainBinaryName 必须保持 Zaiji，当前为 ${String(tauriRaw.mainBinaryName)}。`,
      });
    }
    if (tauriRaw.productName !== '崽记') {
      violations.push({
        file: tauriConfPath,
        reason: `productName 必须保持「崽记」，当前为 ${String(tauriRaw.productName)}。`,
      });
    }
  }
  for (const confRel of [
    'apps/desktop/src-tauri/tauri.conf.json',
    'apps/desktop/src-tauri/tauri.test.conf.json',
  ]) {
    const confAbs = resolve(root, confRel);
    if (!existsSync(confAbs)) {
      violations.push({ file: confRel, reason: '缺少必需的 Tauri 配置文件。' });
      continue;
    }
    const raw = readJsonUnknown(confAbs);
    const win =
      isRecord(raw) && isRecord(raw.bundle) && isRecord(raw.bundle.windows)
        ? raw.bundle.windows
        : undefined;
    const mode = win && isRecord(win.webviewInstallMode) ? win.webviewInstallMode.type : undefined;
    if (mode !== 'embedBootstrapper') {
      violations.push({
        file: confRel,
        reason: `bundle.windows.webviewInstallMode.type 必须为 embedBootstrapper（禁止退回不安全 NSISdl 在线下载），当前为 ${String(mode)}。`,
      });
    }
    const compression = win && isRecord(win.nsis) ? win.nsis.compression : undefined;
    if (compression !== 'lzma') {
      violations.push({
        file: confRel,
        reason: `bundle.windows.nsis.compression 必须为 lzma（确保固实高压缩率），当前为 ${String(compression)}。`,
      });
    }
  }

  const vitePath = 'apps/desktop/vite.config.ts';
  const viteAbs = resolve(root, vitePath);
  const excludedSet = extractViteOptimizeExclude(readFileSync(viteAbs, 'utf8'));
  if (!excludedSet) {
    violations.push({ file: vitePath, reason: '缺少有效的 optimizeDeps.exclude 数组配置段。' });
  } else {
    for (const pkg of REQUIRED_OPTIMIZE_EXCLUDE) {
      if (!excludedSet.has(pkg)) {
        violations.push({ file: vitePath, reason: `optimizeDeps.exclude 缺少运行态子包 ${pkg}。` });
      }
    }
  }

  const pkgManifests = normalized.filter((f) => /^packages\/[^/]+\/package\.json$/.test(f));
  for (const manifest of pkgManifests) {
    const abs = resolve(root, manifest);
    if (!existsSync(abs)) continue;
    const raw = readJsonUnknown(abs);
    if (!isRecord(raw) || !isRecord(raw.dependencies)) continue;
    for (const [dep, version] of Object.entries(raw.dependencies)) {
      if (dep.startsWith('@zaiji/') && version !== 'workspace:*') {
        violations.push({
          file: manifest,
          reason: `内部子包依赖 ${dep} 必须使用 workspace:*，当前为 ${String(version)}。`,
        });
      }
      if (FORBIDDEN_PACKAGE_RUNTIME_DEPS.has(dep)) {
        violations.push({
          file: manifest,
          reason: `共享宿主依赖 ${dep} 严禁写入子包 dependencies，请声明在 peerDependencies。`,
        });
      }
    }
  }

  const multiCargoPath = 'crates/multi-launch/Cargo.toml';
  if (cargoTomlDependsOnTauri(readFileSync(resolve(root, multiCargoPath), 'utf8'))) {
    violations.push({
      file: multiCargoPath,
      reason: '纯 Rust 核心库 crates/multi-launch 严禁在任何依赖表引入 tauri 依赖。',
    });
  }

  const multiShellFiles = normalized.filter((f) =>
    /^apps\/desktop\/src-tauri\/src\/multi\/.+\.rs$/.test(f),
  );
  for (const rsFile of multiShellFiles) {
    const abs = resolve(root, rsFile);
    if (!existsSync(abs)) continue;
    if (/\bwindows_sys\b/.test(readFileSync(abs, 'utf8'))) {
      violations.push({
        file: rsFile,
        reason: 'Tauri 多开薄适配层严禁直接调用 windows_sys，请下沉至 crates/multi-launch。',
      });
    }
  }

  const capabilityFiles = normalized.filter((f) =>
    /^apps\/desktop\/src-tauri\/capabilities\/.+\.json$/.test(f),
  );
  for (const capFile of capabilityFiles) {
    const abs = resolve(root, capFile);
    if (!existsSync(abs)) continue;
    const raw = readJsonUnknown(abs);
    if (!isRecord(raw) || !Array.isArray(raw.permissions)) continue;
    for (const perm of raw.permissions) {
      if (
        perm === 'opener:default' ||
        perm === 'opener:allow-reveal-item-in-dir' ||
        perm === 'opener:allow-open-path'
      ) {
        violations.push({
          file: capFile,
          reason: `严禁启用无作用域高权限插件能力 ${perm}，本地路径打开须走受控 Rust 白名单命令。`,
        });
      }
    }
  }
  return violations;
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 },
  );
  const violations = auditConfigInvariants(root, listed.split('\0').filter(Boolean));
  if (violations.length > 0) {
    for (const v of violations) console.error(`[verify-config-invariants] ${v.file}: ${v.reason}`);
    process.exit(1);
  }
  console.info('[verify-config-invariants] 通过（Tauri/Vite/子包依赖/多开薄壳 0 违规）。');
}
