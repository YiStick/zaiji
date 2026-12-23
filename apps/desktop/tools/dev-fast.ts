/** @file 快速桌面开发入口：4 个必需读取组件均就绪时跳过 build:reader，直接启动 Tauri 开发客户端。 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Tauri 开发与打包必需的 4 个读取器 release 产物文件名。 */
export const REQUIRED_READER_ARTIFACTS = [
  'zaiji-live-launcher.exe',
  'zaiji_live_agent_v1.dll',
  'zaiji_identity_agent_v1.dll',
  'zaiji_location_agent_v1.dll',
] as const;

/** 读取组件就绪状态检查结果。 */
export interface ReaderArtifactsStatus {
  /** 读取器 release 产物目录绝对路径。 */
  readonly readerReleaseDir: string;
  /** 已存在的必需组件文件名列表。 */
  readonly present: readonly string[];
  /** 缺失的必需组件文件名列表。 */
  readonly missing: readonly string[];
  /** 4 个必需组件是否全部齐备。 */
  readonly ready: boolean;
}

/** 快速开发启动计划中的单个命令步骤。 */
export interface DevFastStep {
  /** 步骤展示名称。 */
  readonly label: string;
  /** 传给 pnpm 的参数列表。 */
  readonly args: readonly string[];
}

/** 快速开发执行计划。 */
export interface DevFastPlan {
  /** 读取组件检测结果。 */
  readonly artifacts: ReaderArtifactsStatus;
  /** 是否跳过 pnpm build:reader。 */
  readonly skipReaderBuild: boolean;
  /** 按顺序待执行的 pnpm 步骤列表。 */
  readonly steps: readonly DevFastStep[];
}

/** 单步骤执行函数类型，便于单测注入替身。 */
export type DevFastStepRunner = (step: DevFastStep, repoRoot: string) => Promise<void>;

/** 执行快速开发流程的可选依赖注入参数。 */
export interface RunDevFastOptions {
  /** 仓库根目录，缺省按脚本路径自动推导。 */
  readonly repoRoot?: string;
  /** 文件存在性判断函数，默认使用 fs.existsSync。 */
  readonly fileExists?: (filePath: string) => boolean;
  /** 单步骤执行器，默认拉起本机 pnpm 子进程。 */
  readonly runStep?: DevFastStepRunner;
  /** 日志输出回调，默认 console.info。 */
  readonly log?: (message: string) => void;
}

/**
 * 校验 crates/live-reader/target/release 下 4 个必需读取组件是否全部存在。
 * @param repoRoot 仓库根目录绝对路径。
 * @param fileExists 文件存在性判断函数，便于单测隔离文件系统。
 * @returns 读取组件齐备状态及已存在/缺失清单。
 */
export function checkReaderArtifacts(
  repoRoot: string,
  fileExists: (filePath: string) => boolean = existsSync,
): ReaderArtifactsStatus {
  const readerReleaseDir = resolve(repoRoot, 'crates/live-reader/target/release');
  const present: string[] = [];
  const missing: string[] = [];
  for (const artifact of REQUIRED_READER_ARTIFACTS) {
    if (fileExists(join(readerReleaseDir, artifact))) {
      present.push(artifact);
    } else {
      missing.push(artifact);
    }
  }
  return {
    readerReleaseDir,
    present,
    missing,
    ready: missing.length === 0,
  };
}

/**
 * 根据读取组件就绪情况生成快速开发启动计划。
 * @param repoRoot 仓库根目录绝对路径。
 * @param fileExists 文件存在性判断函数，便于单测隔离文件系统。
 * @returns 包含是否跳过构建与待执行步骤列表的完整计划。
 */
export function buildDevFastPlan(
  repoRoot: string,
  fileExists: (filePath: string) => boolean = existsSync,
): DevFastPlan {
  const artifacts = checkReaderArtifacts(repoRoot, fileExists);
  const steps: DevFastStep[] = [];
  if (!artifacts.ready) {
    steps.push({ label: 'build:reader', args: ['build:reader'] });
  }
  steps.push({
    label: 'tauri dev',
    args: ['--dir', 'apps/desktop', 'tauri', 'dev', '--', '--locked'],
  });
  return {
    artifacts,
    skipReaderBuild: artifacts.ready,
    steps,
  };
}

/**
 * 通过 pnpm 执行单个子步骤并继承标准输入输出。
 * @param step 待执行步骤。
 * @param repoRoot 仓库根目录绝对路径。
 */
async function spawnPnpmStep(step: DevFastStep, repoRoot: string): Promise<void> {
  const manager = process.env.npm_execpath;
  const isNodeEntry = Boolean(manager && /\.[cm]?js$/i.test(manager));
  const program = manager ? (isNodeEntry ? process.execPath : manager) : 'pnpm';
  const args = manager && isNodeEntry ? [manager, ...step.args] : [...step.args];
  const useShell = !manager && process.platform === 'win32';

  await new Promise<void>((resolveStep, rejectStep) => {
    const child = spawn(program, args, {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: useShell,
    });
    child.once('error', (reason) => {
      rejectStep(new Error(`[dev:fast] ${step.label} 无法启动`, { cause: reason }));
    });
    child.once('close', (code, signal) => {
      if (code === 0) resolveStep();
      else rejectStep(new Error(`[dev:fast] ${step.label} 退出失败（${signal ?? code}）`));
    });
  });
}

/**
 * 执行智能快速开发流程：读取组件齐备时直接起 Tauri，缺失时先构建读取器再起 Tauri。
 * @param options 可选目录与依赖注入参数。
 * @returns 本次实际执行的启动计划。
 */
export async function runDevFast(options: RunDevFastOptions = {}): Promise<DevFastPlan> {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(options.repoRoot ?? resolve(scriptDir, '../../..'));
  const log = options.log ?? ((message: string) => console.info(message));
  const runStep = options.runStep ?? spawnPnpmStep;
  const plan = buildDevFastPlan(repoRoot, options.fileExists);

  if (plan.skipReaderBuild) {
    log(
      `[dev:fast] 检测到 4 个必需读取组件均已就绪（${plan.artifacts.readerReleaseDir}），跳过 pnpm build:reader，直接启动 Tauri 开发客户端。`,
    );
  } else {
    log(
      `[dev:fast] 缺失读取组件（${plan.artifacts.missing.join('、')}），先执行 pnpm build:reader 再启动 Tauri 开发客户端。`,
    );
  }

  for (const step of plan.steps) {
    await runStep(step, repoRoot);
  }
  return plan;
}

/** CLI 入口：仅直接运行本脚本时触发，避免被单测导入时产生副作用。 */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runDevFast();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
