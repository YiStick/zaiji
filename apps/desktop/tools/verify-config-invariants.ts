/** @file 校验单仓库关键配置与架构不变量：Tauri 标识、Vite 热更新排除、子包依赖规范与多开薄壳边界。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 单条配置或架构不变量违规记录。 */
export interface ConfigInvariantViolation {
  /** 涉及文件相对路径。 */
  readonly file: string;
  /** 违规原因。 */
  readonly reason: string;
}

/** 必须排除预构建以维持 50ms 级源码直出热更新的四大运行态子包。 */
const REQUIRED_OPTIMIZE_EXCLUDE = [
  '@zaiji/logger',
  '@zaiji/ui',
  '@zaiji/game-assets',
  '@zaiji/stage3d',
] as const;

/** 不允许出现在运行态子包 dependencies 中的共享宿主依赖（仅允许 peerDependencies / devDependencies）。 */
const FORBIDDEN_PACKAGE_RUNTIME_DEPS = new Set(['react', 'react-dom', 'three']);

/** 判断未知值是否为普通字典对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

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

  // 1. Tauri 核心应用标识与产品名不可漂移（避免用户数据目录与安装路径断裂）。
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

  // 2. Vite optimizeDeps.exclude 必须包含四大运行态子包。
  const vitePath = 'apps/desktop/vite.config.ts';
  const viteContent = readFileSync(resolve(root, vitePath), 'utf8');
  const excludeMatch = /optimizeDeps\s*:\s*\{[\s\S]*?exclude\s*:\s*\[([^\]]*)\]/m.exec(viteContent);
  if (!excludeMatch) {
    violations.push({ file: vitePath, reason: '缺少 optimizeDeps.exclude 配置段。' });
  } else {
    for (const pkg of REQUIRED_OPTIMIZE_EXCLUDE) {
      if (!excludeMatch[1]!.includes(`'${pkg}'`) && !excludeMatch[1]!.includes(`"${pkg}"`)) {
        violations.push({
          file: vitePath,
          reason: `optimizeDeps.exclude 缺少运行态子包 ${pkg}。`,
        });
      }
    }
  }

  // 3. 子包 package.json：内部依赖必须使用 workspace:*；react/react-dom/three 严禁进入 dependencies。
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

  // 4. crates/multi-launch 严禁依赖任何 tauri crate。
  const multiCargoPath = 'crates/multi-launch/Cargo.toml';
  const multiCargo = readFileSync(resolve(root, multiCargoPath), 'utf8');
  const depSection = /\[dependencies\]([\s\S]*?)(?:\n\[|$)/.exec(multiCargo)?.[1] ?? '';
  if (/^\s*tauri(?:[-_][a-z0-9_-]+)?\s*=/im.test(depSection)) {
    violations.push({
      file: multiCargoPath,
      reason: '纯 Rust 核心库 crates/multi-launch 严禁引入任何 tauri 依赖。',
    });
  }

  // 5. apps/desktop/src-tauri/src/multi/** 必须保持薄 IPC 壳层，严禁直接导入 windows_sys。
  const multiShellFiles = normalized.filter((f) =>
    /^apps\/desktop\/src-tauri\/src\/multi\/.+\.rs$/.test(f),
  );
  for (const rsFile of multiShellFiles) {
    const abs = resolve(root, rsFile);
    if (!existsSync(abs)) continue;
    const src = readFileSync(abs, 'utf8');
    if (/\bwindows_sys\b/.test(src)) {
      violations.push({
        file: rsFile,
        reason: 'Tauri 多开薄适配层严禁直接调用 windows_sys，请下沉至 crates/multi-launch。',
      });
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
