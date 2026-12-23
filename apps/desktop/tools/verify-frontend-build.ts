/** @file 在同一个 Node 进程里并行校验前端产物：图片、技能资料、按需加载与 Tree Shaking 门禁。 */
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { assertTreeshake } from './verify-treeshake.ts';

/** 统一工作目录到客户端根目录，确保从仓库根目录直接调用时也能定位 dist 与源码目录。 */
const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (resolve(process.cwd()) !== desktopDir) {
  process.chdir(desktopDir);
}

/** 单项产物校验定义。 */
interface BuildCheckItem {
  /** 失败报错时使用的模块或检查标识。 */
  readonly label: string;
  /** 执行该项只读产物校验。 */
  readonly run: () => Promise<void>;
}

/** checks 是读取同一份生产产物的四个独立检查入口。 */
const checks: readonly BuildCheckItem[] = [
  {
    label: './verify-image-build.ts',
    run: async () => void (await import('./verify-image-build.ts')),
  },
  {
    label: './verify-skill-build.ts',
    run: async () => void (await import('./verify-skill-build.ts')),
  },
  {
    label: './verify-client-loading.ts',
    run: async () => void (await import('./verify-client-loading.ts')),
  },
  {
    label: './verify-treeshake.ts',
    run: async () => {
      assertTreeshake();
    },
  },
];

/** started、results 记录这组检查耗时，并保留各项错误。 */
const started = performance.now();
const results = await Promise.allSettled(
  checks.map(async (check) => {
    try {
      await check.run();
    } catch (cause) {
      throw new Error(`前端产物校验失败 ${check.label}`, { cause });
    }
  }),
);
/** failures 全部输出后再设置退出码，便于定位并发检查中的每个失败。 */
const failures = results.filter(
  (result): result is PromiseRejectedResult => result.status === 'rejected',
);
for (const failure of failures) console.error(failure.reason);
if (failures.length) process.exitCode = 1;
else console.info(`前端产物检查通过，耗时 ${((performance.now() - started) / 1000).toFixed(1)} 秒`);
