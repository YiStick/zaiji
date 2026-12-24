/** @file 验证受控并发、失败释放、策略校验和分组统计，不用模拟数据声称真实游戏提速。 */
import { beforeEach, expect, it } from 'vitest';
import {
  createInitializationGate,
  loadLaunchPerformance,
} from '../src/features/multi-launch/services/launch-performance';
import { summarizeLaunchTimings } from '../src/features/multi-launch/model/launch-benchmark';
import { stubHardwareConcurrency } from './helpers/batch-launch-context';

beforeEach(() => localStorage.clear());

it('受限任务失败也释放槽位，后续任务不会永久阻塞', async () => {
  /** run 限制到一个任务；release 控制首任务失败时机；order 验证先后顺序。 */
  const run = createInitializationGate(1);
  let release: () => void = () => {
    throw new Error('任务尚未开始');
  };
  const order: string[] = [];
  const first = run(async () => {
    order.push('first');
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    throw new Error('fixture');
  }).catch(() => 'failed');
  const second = run(async () => {
    order.push('second');
    return 2;
  });
  expect(order).toEqual(['first']);
  release();
  expect(await Promise.all([first, second])).toEqual(['failed', 2]);
  expect(order).toEqual(['first', 'second']);
});

it.each([4, 6, 8])('模拟%d窗的2、4、8并发均不超限，全部任务都执行', async (count) => {
  for (const limit of [2, 4, 8]) {
    /** active、maximum 记录实际同时执行数，gates 逐轮放行任务，completed 不依赖任务完成顺序。 */
    const run = createInitializationGate(limit);
    let active = 0,
      maximum = 0,
      completed = 0;
    const gates: Array<() => void> = [];
    const tasks = Array.from({ length: count }, () =>
      run(async () => {
        active += 1;
        maximum = Math.max(maximum, active);
        await new Promise<void>((resolve) => gates.push(resolve));
        active -= 1;
        completed += 1;
      }),
    );
    while (completed < count) {
      gates.splice(0).forEach((release) => release());
      await Promise.resolve();
      await Promise.resolve();
    }
    await Promise.all(tasks);
    expect(maximum).toBe(Math.min(count, limit));
    expect(completed).toBe(count);
  }
});

it('合法或损坏的历史测试策略均不再覆盖标准启动', () => {
  /** standard为当前硬件提示下的标准策略，不由历史存储决定。 */
  const standard = loadLaunchPerformance();
  localStorage.setItem(
    'pinganchong-launch-performance-v1',
    JSON.stringify({ profile: 'baseline', asynchronous: false, concurrency: 2, scenario: 'warm' }),
  );
  expect(loadLaunchPerformance()).toEqual(standard);
  expect(standard).toMatchObject({
    profile: 'adaptive',
    asynchronous: true,
    scenario: 'unclassified',
  });
  localStorage.setItem(
    'pinganchong-launch-performance-v1',
    JSON.stringify({ profile: 'adaptive', asynchronous: true, concurrency: 0, scenario: 'warm' }),
  );
  expect(loadLaunchPerformance()).toEqual(standard);
});

it('默认初始化并发数按逻辑核心数一半取整并在四核与八核环境下分别落为二与四', () => {
  const restoreFour = stubHardwareConcurrency(4);
  try {
    expect(loadLaunchPerformance().concurrency).toBe(2);
  } finally {
    restoreFour();
  }
  const restoreEight = stubHardwareConcurrency(8);
  try {
    expect(loadLaunchPerformance().concurrency).toBe(4);
  } finally {
    restoreEight();
  }
});

it('统计按场景和策略分组，失败和取消不拉低成功中位数与P95', () => {
  /** base 是安全计时结构，十次成功与失败、取消共同验证统计分母。 */
  const base = {
    revision: 'startup-adaptive-v1',
    requested: 4,
    started: 4,
    ready: 4,
    visible: 4,
    failures: 0,
    cancelled: false,
    layoutDone: true,
    configuration: { profile: 'adaptive', asynchronous: true, concurrency: 4, scenario: 'warm' },
  };
  const records = Array.from({ length: 10 }, (_, index) => ({
    ...base,
    totalMs: (index + 1) * 1000,
    firstVisibleMs: 100,
    allVisibleMs: 200,
    allReadyMs: 500,
  }));
  const result = summarizeLaunchTimings([
    ...records,
    { ...base, ready: 0, failures: 4, totalMs: 20 },
    { ...base, cancelled: true, totalMs: 1 },
    { ...base, totalMs: 9000, configuration: { ...base.configuration, scenario: 'cold' } },
    { ...base, totalMs: 'bad' },
    { ...base, totalMs: 5000, revision: 'startup-initial-size-v2' },
  ]);
  expect(result[0]).toMatchObject({
    samples: 12,
    completed: 10,
    failed: 1,
    cancelled: 1,
    medianMs: 5500,
    p95Ms: 10000,
    enoughSamples: true,
    firstVisibleMedianMs: 100,
  });
  expect(result[1]).toMatchObject({ samples: 1, enoughSamples: false });
  /** 预设版与旧版独立统计，不能用混合样本宣称提速。 */
  expect(result[2]).toMatchObject({ samples: 1, medianMs: 5000 });
  expect(result[2].group).toContain('startup-initial-size-v2');
  expect(JSON.stringify(result)).not.toContain('account');
});
