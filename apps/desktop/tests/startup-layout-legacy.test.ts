/** @file 验证独立回退仍保留未运行占位和未勾选运行窗口，历史统计按修订及开关隔离。 */
import { afterEach, expect, it, vi } from 'vitest';
import { completeStartupLayoutLegacy } from '../src/features/multi-launch/services/startup-layout-legacy';
import { summarizeLaunchTimings } from '../src/features/multi-launch/model/launch-benchmark';
import { instanceReadinessFixture } from './helpers/instance-readiness';

/** 回退协议的原生快照替身，排列由显式回调承接。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
afterEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
});

it('回退路径保留未启动勾选占位、未勾选运行项和失败边界', async () => {
  const profiles = ['pending', 'active'].map((id) => ({
    id,
    selected: id === 'pending',
    width: 640,
    height: 360,
    x: 0,
    y: 0,
    title: '',
  }));
  bridge.invoke.mockResolvedValue(
    instanceReadinessFixture(['pending', 'active'], new Set(['active'])),
  );
  const arrange = vi.fn().mockResolvedValue(true);
  expect(await completeStartupLayoutLegacy(profiles, arrange)).toBe(true);
  expect(arrange).toHaveBeenCalledWith(
    [profiles[1]],
    [profiles[0], { ...profiles[1], selected: true }],
  );
  bridge.invoke.mockResolvedValue(instanceReadinessFixture(['pending', 'active'], new Set()));
  await expect(completeStartupLayoutLegacy(profiles, arrange)).rejects.toThrow('未找到');
  expect(arrange).toHaveBeenCalledTimes(1);
});

it('旧修订与本版新旧收尾开关分别分组，不能混合样本宣称提速', () => {
  const base = {
    requested: 4,
    started: 4,
    ready: 4,
    visible: 4,
    failures: 0,
    cancelled: false,
    layoutDone: true,
    totalMs: 4600,
  };
  const summaries = summarizeLaunchTimings([
    { ...base, revision: 'startup-native-pipeline-v3' },
    { ...base, revision: 'startup-native-layout-v4' },
    { ...base, revision: 'startup-native-layout-v4', experiments: { nativeLayout: false } },
  ]);
  expect(summaries).toHaveLength(3);
  expect(summaries.map((item) => item.samples)).toEqual([1, 1, 1]);
  expect(summaries[0].group).toContain('"nativeLayout":false');
  expect(summaries[1].group).toContain('"nativeLayout":true');
  expect(summaries[2].group).toContain('"nativeLayout":false');
});
