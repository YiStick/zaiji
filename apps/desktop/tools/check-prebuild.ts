/** @file 两阶段编排构建前检查：阶段 1 并发执行静态与原生检查，阶段 2 独占 CPU 顺序运行子包与桌面端覆盖率测试。 */
import { spawn } from 'node:child_process';

/** 从包管理器入口启动脚本，Windows 下无需通过 shell 拼接参数。 */
const manager = process.env.npm_execpath;
if (!manager) throw new Error('请通过 pnpm check:prebuild 运行客户端检查');
/** program、prefix 兼容脚本入口和独立可执行的包管理器。 */
const isNodeEntry = /\.[cm]?js$/i.test(manager);
const program = isNodeEntry ? process.execPath : manager;
const prefix = isNodeEntry ? [manager, 'run'] : ['run'];

/** 阶段 1 并发检查清单：仅运行静态门禁与原生 Rust 检查，避免与 jsdom 覆盖率测试互相抢满 CPU。 */
const stageOneScripts: readonly string[] = ['check:static', 'test:native'];

/** 阶段 2 独占检查清单：待编译与静态检查全部通过后按序独占 CPU 运行，消除 CI 低核环境下的 jsdom 超时抖动。 */
const stageTwoScripts: readonly string[] = ['test:packages:coverage', 'test:coverage'];

/**
 * 执行单项构建前检查并输出耗时。
 * @param script 已定义的客户端检查命令。
 * @returns 检查通过后的完成任务，失败时抛出包含退出状态与耗时的错误。
 */
async function runCheck(script: string): Promise<void> {
  /** started 记录单项单调时间，便于查看构建前检查的瓶颈。 */
  const started = performance.now();
  await new Promise<void>((resolve, reject) => {
    /** child 继承输出，任何检查失败均须阻止后续构建。 */
    const child = spawn(program, [...prefix, script], { stdio: 'inherit', windowsHide: true });
    child.once('error', (reason) => reject(new Error(`${script} 无法启动`, { cause: reason })));
    child.once('close', (code, signal) => {
      const elapsedSec = ((performance.now() - started) / 1000).toFixed(1);
      if (code === 0) resolve();
      else reject(new Error(`${script} 失败（${signal ?? code}，耗时 ${elapsedSec} 秒）`));
    });
  });
  console.info(
    `[check:prebuild] ${script} 通过，耗时 ${((performance.now() - started) / 1000).toFixed(1)} 秒`,
  );
}

/**
 * 执行两阶段构建前门禁：阶段 1 任一项失败即汇总报错并提前止损，全绿后再进入阶段 2。
 * @returns 编排结束后的任务；存在失败项时设置非零退出码。
 */
async function main(): Promise<void> {
  /** totalStarted 记录两阶段全流程的总耗时起点。 */
  const totalStarted = performance.now();

  /** stageOneStarted 与 stageOneResults 记录阶段 1 并发检查耗时与每项结果。 */
  const stageOneStarted = performance.now();
  const stageOneResults = await Promise.allSettled(stageOneScripts.map(runCheck));
  const stageOneSec = ((performance.now() - stageOneStarted) / 1000).toFixed(1);
  /** failures 保留阶段 1 每项失败原因，防止并发输出掩盖真实错误。 */
  const failures = stageOneResults.filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  if (failures.length > 0) {
    console.error(
      `[check:prebuild] 阶段 1 失败（${failures.length}/${stageOneScripts.length} 项未通过，耗时 ${stageOneSec} 秒），已提前终止，跳过阶段 2（${stageTwoScripts.join(' -> ')}）：`,
    );
    for (const failure of failures) console.error(failure.reason);
    process.exitCode = 1;
    return;
  }
  console.info(
    `[check:prebuild] 阶段 1 全部 ${stageOneScripts.length} 项通过，耗时 ${stageOneSec} 秒；开始阶段 2（${stageTwoScripts.join(' -> ')}）`,
  );

  /** 阶段 2 独占 CPU 顺序执行子包与桌面端覆盖率测试，避免并发争抢引发超时抖动。 */
  try {
    for (const script of stageTwoScripts) {
      await runCheck(script);
    }
  } catch (reason: unknown) {
    const totalSec = ((performance.now() - totalStarted) / 1000).toFixed(1);
    console.error(`[check:prebuild] 阶段 2 失败（总耗时 ${totalSec} 秒）：`);
    console.error(reason);
    process.exitCode = 1;
    return;
  }

  /** totalSec 记录两阶段全部通过时的总耗时秒数。 */
  const totalSec = ((performance.now() - totalStarted) / 1000).toFixed(1);
  console.info(`[check:prebuild] 全部构建前检查通过，总耗时 ${totalSec} 秒`);
}

await main();
