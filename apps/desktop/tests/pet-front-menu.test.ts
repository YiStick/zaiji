/** @file 验证第一层级「前置多开窗口」纯状态机与桌崽式神本地头像解析纯函数。 */
import { describe, expect, it } from 'vitest';
import { resolvePetCharacterAvatar } from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import {
  buildPetFrontMenuEntry,
  type MultiPreset,
  type PetPresetMenuEntry,
} from '../src/features/multi-launch/presets';

const id1 = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const id3 = '33333333-3333-4333-8333-333333333333';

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

/** 构造前置入口测试入参。@param overrides 覆盖字段。@returns 状态机入参。 */
function makeInput(
  overrides: Partial<Parameters<typeof buildPetFrontMenuEntry>[0]> = {},
): Parameters<typeof buildPetFrontMenuEntry>[0] {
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

/** 提取子菜单文案列表。@param entry 菜单项。@returns 文案数组。 */
const subLabels = (entry: PetPresetMenuEntry): string[] =>
  entry.kind === 'submenu'
    ? entry.items.map((item) => (item.kind === 'divider' ? '---' : item.label))
    : [];

describe('桌宠右键第一层级「前置多开窗口」状态机', () => {
  it('未启动、加载中与忙碌态均返回禁用态不可点击项', () => {
    expect(buildPetFrontMenuEntry(makeInput())).toEqual({
      kind: 'action',
      label: '前置窗口（未启动）',
      disabled: true,
      danger: false,
      intent: { kind: 'none' },
    });
    expect(buildPetFrontMenuEntry(makeInput({ loading: true }))).toMatchObject({
      label: '前置窗口 · 检测中',
      disabled: true,
    });
    expect(buildPetFrontMenuEntry(makeInput({ pendingAction: 'front' }))).toMatchObject({
      label: '正在前置窗口…',
      disabled: true,
    });
    expect(buildPetFrontMenuEntry(makeInput({ pendingAction: 'close' }))).toMatchObject({
      label: '前置窗口 · 忙碌中',
      disabled: true,
    });
    expect(buildPetFrontMenuEntry(makeInput({ isLaunchBusy: true }))).toMatchObject({
      label: '前置窗口 · 忙碌中',
      disabled: true,
    });
  });

  it('单方案运行中返回一级直触前置动作，多方案同时运行展开方案选择子菜单', () => {
    const singleRunning = buildPetFrontMenuEntry(
      makeInput({
        states: { [id1]: { pid: 10, running: true }, [id2]: { pid: 11, running: true } },
      }),
    );
    expect(singleRunning).toEqual({
      kind: 'action',
      label: '前置「魂土三开」(2个)',
      disabled: false,
      danger: false,
      intent: { kind: 'front', presetId: 'preset-a' },
    });

    const otherPreset = makePreset({
      id: 'preset-b',
      name: '斗技单开',
      pinned: false,
      profiles: [{ id: id3, selected: true, title: '甲', width: 960, height: 540, x: 0, y: 0 }],
    });
    const multiRunning = buildPetFrontMenuEntry(
      makeInput({
        presets: [makePreset(), otherPreset],
        states: {
          [id1]: { pid: 10, running: true },
          [id2]: { pid: 11, running: true },
          [id3]: { pid: 12, running: true },
        },
      }),
    );
    expect(multiRunning).toMatchObject({ kind: 'submenu', label: '前置窗口 (3个)' });
    expect(subLabels(multiRunning)).toEqual(['前置「魂土三开」(2个)', '前置「斗技单开」(1个)']);
  });
});

describe('桌崽式神圆心本地头像解析', () => {
  it('优先返回本地图鉴正方形头像，未入库式神回退本地立绘，未知无图角色返回空串', () => {
    expect(resolvePetCharacterAvatar('ootengu')).toBe('/assets/shikigami/611.webp');
    expect(resolvePetCharacterAvatar('shiranui')).toBe('/assets/shikigami/330.png');
    expect(resolvePetCharacterAvatar('sp-huojinshen')).toBe('/assets/pets/sp-huojinshen.png');
    expect(resolvePetCharacterAvatar('unknown-custom-pet')).toBe('');
  });
});
