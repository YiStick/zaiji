/** @file 按单向依赖层级顺序执行五大内部子包 V8 覆盖率硬门禁（四项均须 ≥ 95%）。 */
import { ok } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

/** 五大内部子包自底向上的架构验收顺序。 */
const ARCHITECTURAL_LAYERS = ['logger', 'ui', 'game-assets', 'stage3d', 'asset-extractor'] as const;

/** 单项覆盖率百分比摘要结构。 */
interface MetricPct {
  readonly pct: number;
  readonly covered: number;
  readonly total: number;
}

/** Vitest json-summary 总计字段契约。 */
interface CoverageSummaryTotal {
  readonly statements: MetricPct;
  readonly branches: MetricPct;
  readonly functions: MetricPct;
  readonly lines: MetricPct;
}

const helperRoot = resolve(import.meta.dirname, '..');
const vitestEntry = resolve(helperRoot, 'node_modules/vitest/vitest.mjs');
const requested = process.argv.slice(2);
const targets =
  requested.length > 0
    ? ARCHITECTURAL_LAYERS.filter((pkg) => requested.includes(pkg))
    : ARCHITECTURAL_LAYERS;

ok(targets.length > 0, `未匹配任何有效子包名：${requested.join(', ')}`);

/** 逐层执行子包单测与 95% 覆盖率校验（门禁仅需 text + json-summary，跳过随后即删的 HTML 报告以减少 Windows I/O）。 */
for (const pkg of targets) {
  const pkgRoot = resolve(helperRoot, '../..', 'packages', pkg);
  const covDir = resolve(pkgRoot, 'coverage');
  if (existsSync(covDir)) rmSync(covDir, { recursive: true, force: true });

  const started = performance.now();
  console.info(`
[Layer Check] 开始核验 @zaiji/${pkg} 四项覆盖率（门禁 ≥ 95%）...`);
  const run = spawnSync(
    process.execPath,
    [
      vitestEntry,
      'run',
      '--root',
      pkgRoot,
      '--coverage',
      '--coverage.reporter',
      'text',
      '--coverage.reporter',
      'json-summary',
    ],
    {
      cwd: helperRoot,
      stdio: 'inherit',
      windowsHide: true,
    },
  );

  const summaryPath = resolve(covDir, 'coverage-summary.json');
  const summaryRaw: unknown = existsSync(summaryPath)
    ? JSON.parse(readFileSync(summaryPath, 'utf8'))
    : null;
  if (existsSync(covDir)) rmSync(covDir, { recursive: true, force: true });

  const elapsedSec = ((performance.now() - started) / 1000).toFixed(1);
  if (run.status !== 0) {
    throw new Error(
      `@zaiji/${pkg} 单测或 95% 覆盖率门禁未通过（exit=${run.status ?? 1}，耗时 ${elapsedSec} 秒）`,
    );
  }
  ok(
    summaryRaw !== null && typeof summaryRaw === 'object' && 'total' in summaryRaw,
    `@zaiji/${pkg} 未生成有效的 coverage-summary.json`,
  );
  const total = (summaryRaw as { readonly total: CoverageSummaryTotal }).total;
  for (const key of ['statements', 'branches', 'functions', 'lines'] as const) {
    ok(total[key].pct >= 95, `@zaiji/${pkg} ${key} 覆盖率 ${total[key].pct}% 低于 95% 硬门禁`);
  }
  console.info(
    `[PASS] @zaiji/${pkg}（${elapsedSec}s）-> Statements ${total.statements.pct}% | Branches ${total.branches.pct}% | Functions ${total.functions.pct}% | Lines ${total.lines.pct}%`,
  );
}
