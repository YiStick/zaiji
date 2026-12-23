/** @file 验证多开方案启停公共纯函数、自适应单入口 9 类边界状态机与跨方案去重。 */
import { describe, expect, it } from 'vitest';
import {
  buildPetPresetMenuEntry,
  collectSelectedProfileIds,
  evaluatePresetRunState,
  getFeaturedPreset,
  summarizePresetRun,
  type MultiPreset,
  type PetPresetMenuEntry,
} from '../src/features/multi-launch/presets';

const id1 = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const id3 = '33333333-3333-4333-8333-333333333333';
const id4 = '44444444-4444-4444-8444-444444444444';

/** 提取子菜单项展示文案列表。@param entry 菜单项。@returns 文案数组。 */
const subLabels = (entry: PetPresetMenuEntry): string[] =>
  entry.kind === 'submenu'
    ? entry.items.map((item) => (item.kind === 'divider' ? '---' : item.label))
    : [];

/** 构造测试用多开方案。@param overrides 覆盖字段。@returns 方案对象。 */
function makePreset(overrides: Partial<MultiPreset> = {}): MultiPreset {
  return {
    id: 'preset-a',
    name: '魂土三开',
    pinned: true,
    updatedAt: 100,
    monitorId: '',
    layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
    profiles: [
      { id: id1, selected: true, title: '大号', width: 960, height: 540, x: 0, y: 0 },
      { id: id2, selected: true, title: '司机', width: 960, height: 540, x: 0, y: 0 },
    ],
    ...overrides,
  };
}

/** 构造标准单入口输入。@param overrides 覆盖字段。@returns 状态机输入。 */
function makeInput(
  overrides: Partial<Parameters<typeof buildPetPresetMenuEntry>[0]> = {},
): Parameters<typeof buildPetPresetMenuEntry>[0] {
  return {
    presets: [makePreset()],
    states: { [id1]: { pid: null, running: false }, [id2]: { pid: null, running: false } },
    rootConfigured: true,
    loading: false,
    isLaunchBusy: false,
    pendingAction: '',
    ...overrides,
  };
}

describe('多开方案首选排序、跨方案去重与运行态评估', () => {
  it('按置顶优先与更新时间倒序选取首选方案，并跨方案去重勾选窗口', () => {
    const p1 = makePreset({ id: 'p1', pinned: true, updatedAt: 10 });
    const p2 = makePreset({ id: 'p2', pinned: true, updatedAt: 50 });
    const p3 = makePreset({
      id: 'p3',
      pinned: false,
      updatedAt: 999,
      profiles: [
        { id: id1, selected: true, title: '复用', width: 960, height: 540, x: 0, y: 0 },
        { id: id3, selected: false, title: '未勾', width: 960, height: 540, x: 0, y: 0 },
        { id: id4, selected: true, title: '独有', width: 960, height: 540, x: 0, y: 0 },
      ],
    });
    expect(getFeaturedPreset([p1, p3, p2])?.id).toBe('p2');
    expect(getFeaturedPreset([])).toBeNull();
    expect(collectSelectedProfileIds([p1, p3])).toEqual([id1, id2, id4]);

    const partial = summarizePresetRun(p1, {
      [id1]: { pid: 101, running: true },
      [id2]: { pid: null, running: false },
    });
    expect(
      evaluatePresetRunState({
        preset: p1,
        summary: partial,
        rootConfigured: true,
        isBusy: false,
        monitorOffline: true,
      }),
    ).toMatchObject({ canLaunch: false, launchDisabledReason: 'monitor-offline' });
  });
});

describe('桌宠右键自适应单入口状态机（全部 9 类边界）', () => {
  it('覆盖 ① 全未运行、② 全已运行、③ 部分运行最简 2 项子菜单、④ 忙碌态与 ⑤ 加载态', () => {
    expect(buildPetPresetMenuEntry(makeInput())).toEqual({
      kind: 'action',
      label: '一键启动多开 · 魂土三开',
      disabled: false,
      danger: false,
      intent: { kind: 'start', presetId: 'preset-a' },
    });

    const allOn = { [id1]: { pid: 1, running: true }, [id2]: { pid: 2, running: true } };
    const runningEntry = buildPetPresetMenuEntry(makeInput({ states: allOn }));
    expect(runningEntry).toMatchObject({
      kind: 'submenu',
      label: '多开 · 魂土三开 (2/2)',
    });
    expect(subLabels(runningEntry)).toEqual(['管理多开方案', '---', '一键关闭「魂土三开」(2个)']);

    const partial = buildPetPresetMenuEntry(
      makeInput({
        states: { [id1]: { pid: 1, running: true }, [id2]: { pid: null, running: false } },
      }),
    );
    expect(partial).toMatchObject({ kind: 'submenu', label: '多开 · 魂土三开 (1/2)' });
    expect(subLabels(partial)).toEqual(['补启遗漏窗口 (1个)', '---', '一键关闭运行中 (1个)']);

    expect(buildPetPresetMenuEntry(makeInput({ isLaunchBusy: true }))).toMatchObject({
      label: '正在启动多开…',
      disabled: true,
    });
    expect(buildPetPresetMenuEntry(makeInput({ pendingAction: 'front' }))).toMatchObject({
      label: '正在前置多开…',
      disabled: true,
    });
    expect(buildPetPresetMenuEntry(makeInput({ pendingAction: 'close' }))).toMatchObject({
      label: '正在关闭多开…',
      disabled: true,
    });
    expect(buildPetPresetMenuEntry(makeInput({ loading: true }))).toMatchObject({
      label: '多开 · 检查状态中…',
      disabled: true,
    });
  });

  it('覆盖 ⑥ 查询异常 unknown、⑦ 无目录/无勾选防死锁与 ⑧ 跨方案运行子菜单', () => {
    expect(buildPetPresetMenuEntry(makeInput({ states: {} }))).toMatchObject({
      kind: 'submenu',
      label: '多开 · 魂土三开 (状态未知)',
    });
    expect(buildPetPresetMenuEntry(makeInput({ rootConfigured: false }))).toMatchObject({
      label: '多开 · 前往配置目录',
      intent: { kind: 'open-multi-launch' },
    });

    const unselected = makePreset({
      profiles: makePreset().profiles.map((p) => ({ ...p, selected: false })),
    });
    expect(buildPetPresetMenuEntry(makeInput({ presets: [unselected] }))).toMatchObject({
      label: '多开 · 前往勾选窗口',
      intent: { kind: 'open-multi-launch' },
    });

    const otherPreset = makePreset({
      id: 'preset-b',
      name: '斗技双开',
      pinned: false,
      profiles: [
        { id: id3, selected: true, title: '甲', width: 960, height: 540, x: 0, y: 0 },
        { id: id4, selected: true, title: '乙', width: 960, height: 540, x: 0, y: 0 },
      ],
    });
    const cross = buildPetPresetMenuEntry(
      makeInput({
        presets: [makePreset(), otherPreset],
        states: {
          [id1]: { pid: null, running: false },
          [id2]: { pid: null, running: false },
          [id3]: { pid: 9, running: true },
          [id4]: { pid: null, running: false },
        },
      }),
    );
    expect(cross).toMatchObject({ kind: 'submenu', label: '多开 · 斗技双开 运行中 (1/2)' });
    expect(subLabels(cross)).toEqual([
      '启动「魂土三开」(2个)',
      '补启「斗技双开」(1个)',
      '---',
      '一键关闭「斗技双开」(1个)',
    ]);
  });
});
