/** @file 按可用 CPU 上限并发执行 8 项互相独立的只读静态门禁检查，输出单项与总耗时并在任一失败时阻断。 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

/** 单项静态检查任务定义。 */
export interface StaticCheckTask {
  /** 日志展示名称。 */
  readonly name: string;
  /** 子进程执行工作目录。 */
  readonly cwd: string;
  /** 传给 pnpm 的完整参数列表。 */
  readonly args: readonly string[];
}

/** 包管理器调用解析结果。 */
interface PnpmInvoker {
  /** 可执行程序路径。 */
  readonly program: string;
  /** 固定前置参数。 */
  readonly prefix: readonly string[];
  /** 是否需要通过壳启动（仅在直接用 node 调用且无 npm_execpath 时启用）。 */
  readonly shell: boolean;
}

/** 通过脚本绝对路径定位客户端与仓库根目录，不依赖外部工作目录。 */
const toolsDir = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(toolsDir, '..');
const repoRoot = resolve(desktopDir, '../..');

/**
 * 解析当前环境可用的 pnpm 调用方式，优先复用 npm_execpath 避免 Windows 壳拼接。
 * @returns 子进程可执行程序与前置参数。
 */
function resolvePnpmInvoker(): PnpmInvoker {
  const manager = process.env.npm_execpath;
  if (manager) {
    const isNodeEntry = /\.[cm]?js$/i.test(manager);
    return {
      program: isNodeEntry ? process.execPath : manager,
      prefix: isNodeEntry ? [manager] : [],
      shell: false,
    };
  }
  return {
    program: 'pnpm',
    prefix: [],
    shell: process.platform === 'win32',
  };
}

/** 8 项互相独立、纯只读的静态检查任务清单。 */
const tasks: readonly StaticCheckTask[] = [
  { name: 'format:check', cwd: desktopDir, args: ['run', 'format:check'] },
  { name: 'verify:source', cwd: desktopDir, args: ['run', 'verify:source'] },
  { name: 'verify:ui-tokens', cwd: desktopDir, args: ['run', 'verify:ui-tokens'] },
  { name: 'verify:ui-adoption', cwd: desktopDir, args: ['run', 'verify:ui-adoption'] },
  { name: 'verify:hero-panels', cwd: desktopDir, args: ['run', 'verify:hero-panels'] },
  { name: 'verify:safe-deletion', cwd: desktopDir, args: ['run', 'verify:safe-deletion'] },
  { name: 'lint', cwd: desktopDir, args: ['run', 'lint'] },
  { name: 'typecheck', cwd: repoRoot, args: ['run', 'typecheck'] },
];

/**
 * 执行单项静态检查并打印精确耗时秒数。
 * @param task 待执行的静态检查任务。
 * @param invoker 已解析的包管理器调用信息。
 * @returns 单项通过后的耗时（秒）。
 */
async function runStaticCheck(task: StaticCheckTask, invoker: PnpmInvoker): Promise<number> {
  const started = performance.now();
  await new Promise<void>((resolveTask, rejectTask) => {
    const child = spawn(invoker.program, [...invoker.prefix, ...task.args], {
      cwd: task.cwd,
      stdio: 'inherit',
      windowsHide: true,
      shell: invoker.shell,
    });
    child.once('error', (reason) => {
      rejectTask(new Error(`${task.name} 无法启动`, { cause: reason }));
    });
    child.once('close', (code, signal) => {
      const elapsedSec = (performance.now() - started) / 1000;
      if (code === 0) {
        console.info(`[check:static] ${task.name} 通过，耗时 ${elapsedSec.toFixed(2)} 秒`);
        resolveTask();
      } else {
        rejectTask(
          new Error(
            `${task.name} 失败（退出状态 ${signal ?? code}，耗时 ${elapsedSec.toFixed(2)} 秒）`,
          ),
        );
      }
    });
  });
  return (performance.now() - started) / 1000;
}

/**
 * 按上限并发调度只读静态任务，既保持本机高速并行又避免 4 核 CI 与 Rust 编译同跑时进程过度抖动。
 * @param items 待执行任务列表。
 * @param maxConcurrency 同时在途子进程上限。
 * @param invoker 已解析的包管理器调用信息。
 * @returns 所有失败任务的错误列表。
 */
async function runWithConcurrencyLimit(
  items: readonly StaticCheckTask[],
  maxConcurrency: number,
  invoker: PnpmInvoker,
): Promise<unknown[]> {
  const failures: unknown[] = [];
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(maxConcurrency, items.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < items.length) {
      const task = items[cursor]!;
      cursor += 1;
      try {
        await runStaticCheck(task, invoker);
      } catch (reason: unknown) {
        failures.push(reason);
      }
    }
  });
  await Promise.all(workers);
  return failures;
}

/** 按受控并发上限拉起全部 8 项检查，汇总输出所有失败原因后再设置退出码。 */
const invoker = resolvePnpmInvoker();
const maxConcurrency = Math.max(1, Math.min(process.env.CI ? 2 : 4, availableParallelism()));
const totalStarted = performance.now();
const failures = await runWithConcurrencyLimit(tasks, maxConcurrency, invoker);
const totalSec = ((performance.now() - totalStarted) / 1000).toFixed(2);

if (failures.length > 0) {
  console.error(
    `[check:static] 静态检查失败（${failures.length}/${tasks.length} 项未通过），总耗时 ${totalSec} 秒：`,
  );
  for (const failure of failures) {
    console.error(failure);
  }
  process.exitCode = 1;
} else {
  console.info(
    `[check:static] 全部 ${tasks.length} 项静态检查通过（并发上限 ${maxConcurrency}），总耗时 ${totalSec} 秒`,
  );
}
