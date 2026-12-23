/** @file 覆盖多开纯模型边界：首窗更新协议、启动基准统计与原生初始化校验。 */
import { describe, expect, it } from 'vitest';
import {
  gameUpdatedMessage,
  requiresLaunchRestart,
  updateStageLabel,
} from '../src/features/multi-launch/model/game-update';
import { summarizeLaunchTimings } from '../src/features/multi-launch/model/launch-benchmark';
import { parseStartupResult } from '../src/features/multi-launch/model/startup-task';

describe('game-update 首窗更新协议', () => {
  it('校验更新重启标记并映射全部阶段说明', () => {
    expect(gameUpdatedMessage).toContain('重新启动');
    expect(requiresLaunchRestart({ restartRequired: true })).toBe(true);
    expect(requiresLaunchRestart({ restartRequired: false })).toBe(false);
    expect(requiresLaunchRestart(null)).toBe(false);
    expect(updateStageLabel('checking')).toBe('等待首窗检查游戏更新');
    expect(updateStageLabel('updating')).toBe('游戏正在更新，后续窗口暂停启动');
    expect(updateStageLabel('closing')).toBe('游戏更新完成，正在关闭首窗');
    expect(updateStageLabel('unknown')).toBeUndefined();
  });
});

describe('launch-benchmark 启动计时汇总边界', () => {
  it('拦截非数组输入、过滤无效样本并计算中位数/P95/取消与失败统计', () => {
    expect(() => summarizeLaunchTimings('bad')).toThrow('启动计时必须是数组');
    const valid = (totalMs: number, extra: Record<string, unknown> = {}) => ({
      totalMs,
      cancelled: false,
      layoutDone: true,
      started: 2,
      requested: 2,
      ready: 2,
      visible: 2,
      failures: 0,
      revision: 'startup-confirmation-v8',
      configuration: { profile: 'adaptive', asynchronous: true, concurrency: 2, scenario: 'warm' },
      environment: {
        logicalCores: 16,
        highDpi: true,
        targets: [{ width: 960, height: 540 }, { width: 100, height: 100 }, null],
      },
      firstVisibleMs: totalMs - 200,
      allVisibleMs: totalMs - 100,
      allReadyMs: totalMs - 50,
      ...extra,
    });
    const list = summarizeLaunchTimings([
      null,
      { totalMs: -1, cancelled: false, layoutDone: true },
      { ...valid(500), started: 0 },
      { ...valid(500), ready: 5 },
      { ...valid(500), failures: 101 },
      valid(1000),
      valid(2000),
      valid(1500, { cancelled: true }),
      valid(1800, { failures: 1 }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      samples: 4,
      completed: 2,
      cancelled: 1,
      failed: 1,
      medianMs: 1500,
      p95Ms: 2000,
      enoughSamples: false,
    });
  });
});

describe('startup-task 原生初始化结果校验', () => {
  const baseTiming = {
    worker_queue_ms: 1,
    wait_ms: 10,
    queue_ms: 2,
    resize_ms: 20,
    visible_ms: 12,
    total_ms: 40,
  };

  it('拒绝非法协议、矛盾状态与超界计时', () => {
    const cases: Array<[unknown, string]> = [
      [null, '启动初始化结果无效'],
      [{ visible: 'yes' }, '启动初始化协议无效'],
      [
        { visible: true, placed: false, error: null, timing: { ...baseTiming, total_ms: -1 } },
        '启动阶段计时无效',
      ],
      [
        { visible: true, placed: false, error: null, timing: { ...baseTiming, visible_ms: -5 } },
        '窗口可见计时无效',
      ],
      [{ visible: false, placed: false, error: 'err', timing: baseTiming }, '窗口可见状态不一致'],
      [
        {
          visible: false,
          placed: true,
          error: 'err',
          timing: { ...baseTiming, visible_ms: null },
        },
        '窗口定位状态不一致',
      ],
      [
        { visible: true, placed: false, error: null, timing: { ...baseTiming, visible_ms: 99 } },
        '窗口可见时刻超过任务结束',
      ],
      [
        {
          visible: true,
          placed: false,
          error: null,
          timing: baseTiming,
          resize: { client_width: 800, client_height: 600 },
        },
        '窗口尺寸没有精确命中目标',
      ],
      [
        {
          visible: true,
          placed: false,
          error: 'boom',
          timing: baseTiming,
          resize: { client_width: 960, client_height: 540 },
        },
        '窗口初始化状态矛盾',
      ],
      [
        { visible: true, placed: false, error: null, timing: baseTiming, resize: null },
        '初始化未完成且缺少错误信息',
      ],
    ];
    for (const [payload, message] of cases) {
      expect(() => parseStartupResult(payload, 960, 540)).toThrow(message);
    }
  });
});
