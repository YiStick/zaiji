/** @file 覆盖一键提升筛选三标签弹框与 useHeroPanel 异步星级加载和异常分支。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GlobalUpgradeModal } from '../../src/features/soul-analysis/components/GlobalUpgradeModal';
import type {
  GlobalUpgradeBuckets,
  GlobalUpgradeFilterItem,
} from '../../src/features/soul-analysis/model/upgrade-advisor-types';
import { useHeroPanel } from '../../src/features/soul-calculator/hooks/useHeroPanel';
import { heroReferences } from '../../src/features/soul-calculator/model/hero-reference';

/** 构造一条最小全局待强胚子推荐条目。@param uid 标识。@param overrides 局部覆写。@returns 待强条目。 */
function makeUpgradeItem(
  uid: string,
  overrides?: Partial<GlobalUpgradeFilterItem>,
): GlobalUpgradeFilterItem {
  return {
    embryo: {
      uid,
      suitId: '300048',
      suitName: '狂骨',
      position: 2,
      level: 3,
      remainingUpgrades: 4,
      initialLegs: 4,
      mainAttrKey: 'speedAdditionVal',
      mainAttrLabel: '速度',
      innateAttrKey: 'attackAdditionRate',
      innateAttrLabel: '攻击加成',
      speedValue: 5.5,
      substats: [],
      soul: { uid, suitId: 300048, equipId: 120006, strongLevel: 3 },
    } as unknown as GlobalUpgradeFilterItem['embryo'],
    category: 'speed',
    categoryTag: '冲头双速',
    score: 92,
    leverageCount: 2,
    impactedTargets: [
      { targetId: 't1', targetLabel: '招财一速', reason: '副速高', maxEffectiveHits: 4 },
    ],
    reason: '高潜力双速胚子',
    ...overrides,
  } as unknown as GlobalUpgradeFilterItem;
}

describe('GlobalUpgradeModal 与 useHeroPanel 异步形态切换', () => {
  it('GlobalUpgradeModal 覆盖三标签切换、PVE 一石多鸟筛选、多字段搜索、空态与关闭', () => {
    const speedItem = makeUpgradeItem('u-spd');
    const pveMulti = makeUpgradeItem('u-pve-2', {
      category: 'pve',
      categoryTag: '攻暴爆胚子',
      leverageCount: 3,
      impactedTargets: [{ targetId: 't2', targetLabel: '狂骨荒骷髅', gapValue: 120 }],
    });
    const pveSingle = makeUpgradeItem('u-pve-1', {
      category: 'pve',
      categoryTag: '辅助命中',
      leverageCount: 1,
    });
    const buckets: GlobalUpgradeBuckets = {
      speed: [speedItem],
      pve: [pveMulti, pveSingle],
      multiValid: [],
    };
    const onClose = vi.fn();
    const onJump = vi.fn();

    render(
      <GlobalUpgradeModal open={true} buckets={buckets} onClose={onClose} onJumpToSouls={onJump} />,
    );

    /** 默认速度页签：验证关键词分别匹配流派标签、主属性、固有、目标名与无命中空态。 */
    const search = screen.getByLabelText('搜索待强胚子套装、流派或目标');
    fireEvent.change(search, { target: { value: '冲头双速' } });
    expect(screen.getByText(/当前展示 1 \/ 1/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '速度' } });
    expect(screen.getByText(/当前展示 1 \/ 1/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '攻击加成' } });
    expect(screen.getByText(/当前展示 1 \/ 1/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '招财一速' } });
    expect(screen.getByText(/当前展示 1 \/ 1/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '查无此胚' } });
    expect(screen.getByText(/当前暂无符合冲速条件/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });

    /** 切换 PVE 页签并切换「一石多鸟 ≥2 项」与「全部推荐」。 */
    fireEvent.click(screen.getByRole('tab', { name: /PVE \(2\)/ }));
    fireEvent.click(screen.getByRole('button', { name: /一石多鸟 ≥2 项/ }));
    expect(screen.getByText(/狂骨荒骷髅/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /全部推荐/ }));

    /** 切换满属性多有效胚子空页签并点击关闭按钮。 */
    fireEvent.click(screen.getByRole('tab', { name: /满属性多有效胚子 \(0\)/ }));
    expect(screen.getByText(/当前仓库暂无符合满 4 腿/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '关闭' })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('useHeroPanel 覆盖非六星 40 级异步加载离线等级表与未收录取值降级', async () => {
    const hero = heroReferences[0];
    const { result } = renderHook(() => useHeroPanel(null));
    act(() =>
      result.current.applyExternal({
        name: hero.name,
        star: 5,
        level: 35,
        awake: hero.canAwaken ? 'awake' : 'none',
      }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.base.attack).toBeGreaterThan(0);
    expect(result.current.error).toBe('');

    /** 选择非满星非满级并自动夹逼合法等级后仍能异步加载对应离线面板。 */
    act(() =>
      result.current.applyExternal({
        name: hero.name,
        star: 2,
        level: 39,
        awake: hero.canAwaken ? 'unawakened' : 'none',
      }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.selection.level).toBe(20);
    expect(result.current.base.attack).toBeGreaterThan(0);
  });
});
