/** @file 「一键提升筛选」三标签弹框 UI 单元测试：覆盖三页签切换、PVE 一石多鸟过滤、关键词检索与跳转回调。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GlobalUpgradeModal } from '../../src/features/soul-analysis/components/GlobalUpgradeModal';
import type {
  GlobalUpgradeBuckets,
  GlobalUpgradeFilterItem,
} from '../../src/features/soul-analysis/model/upgrade-advisor-types';

/** 构造最小可用的弹框展示条目。 */
function makeItem(
  uid: string,
  suitId: string,
  suitName: string,
  position: number,
  level: number,
  categoryTag: string,
  targets: string[],
  innateAttrLabel: string | null = null,
): GlobalUpgradeFilterItem {
  return {
    embryo: {
      soul: {
        uid,
        equipId: (10 + position) * 10000 + 6,
        suitId: Number(suitId),
        strongLevel: level,
        baseAttrs: { speedAdditionVal: 12 },
        randomAttrs: { speedAdditionVal: 2.8, critRateAdditionVal: 0.03 },
      },
      uid,
      suitId,
      suitName,
      position,
      level,
      mainAttr: 'speedAdditionVal',
      mainAttrLabel: '速度 +12',
      innateAttrLabel,
      initialLegs: 4,
      validLegs: 3,
      currentHits: 0,
      remainingUpgrades: 5,
      maxReachableHits: 5,
      currentFocusValue: 2.8,
      priorityScore: 200,
      reason: '4腿 +0 · 初始 3 有效腿 · 强化 0/5 手（最多可中 5 手）',
    },
    impactedTargets: targets.map((label, idx) => ({
      targetId: `t-${uid}-${idx}`,
      targetLabel: label,
      gapValue: null,
    })),
    leverageCount: targets.length,
    leverageScore: 200,
    categoryTag,
  };
}

describe('GlobalUpgradeModal 三标签与筛选交互', () => {
  it('覆盖速度/PVE/满属性多有效三标签切换、PVE 一石多鸟开关、多字段关键词检索与空态', () => {
    const buckets: GlobalUpgradeBuckets = {
      speed: [makeItem('s1', '300010', '招财猫', 2, 0, '冲头双速', ['一速 · 散件一速'])],
      pve: [
        makeItem(
          'p1',
          '300048',
          '狂骨',
          6,
          0,
          '4腿·3有效',
          ['PVE · 狂骨×荒骷髅', 'PVE · 狂骨×土蜘蛛'],
          '攻击加成 +8%',
        ),
        makeItem('p2', '300030', '破势', 1, 0, '4腿·2有效', ['PVE · 破势×荒骷髅']),
        makeItem('p3', '300052', '荒骷髅', 1, 0, '4腿·3有效', [
          '目标A',
          '目标B',
          '目标C',
          '目标D',
          '目标E',
        ]),
      ],
      multiValid: [
        makeItem('m1', '300086', '隐念', 6, 0, '满4腿·4有效（攻暴爆速）', [
          '通用攻暴输出 / 速攻爆',
        ]),
      ],
    };
    const onJump = vi.fn();
    const onClose = vi.fn();
    render(<GlobalUpgradeModal open buckets={buckets} onClose={onClose} onJumpToSouls={onJump} />);

    // 1. 速度页签默认激活并支持跳转
    expect(screen.getByRole('tab', { name: '速度 (1)' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.getByText('冲头双速')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '去御魂库强化' }));
    expect(onJump).toHaveBeenCalledWith({
      suitId: '300010',
      suitName: '招财猫',
      position: 2,
      level: 0,
      maxLevel: 14,
    });

    // 2. PVE 页签：切换「一石多鸟 ≥2 项」与「全部推荐」、验证 5 项溢出提示及多字段搜索
    fireEvent.click(screen.getByRole('tab', { name: 'PVE (3)' }));
    expect(screen.getByText('等 5 项')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '一石多鸟 ≥2 项（2）' }));
    expect(screen.queryByText(/破势 · 1 号位/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '全部推荐（3）' }));
    expect(screen.getByText(/破势 · 1 号位/)).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: '搜索待强胚子套装、流派或目标' });
    fireEvent.change(search, { target: { value: '攻击加成 +8%' } });
    expect(screen.getByText(/狂骨 · 6 号位/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '速度 +12' } });
    expect(screen.getByText(/狂骨 · 6 号位/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '4腿·2有效' } });
    expect(screen.getByText(/破势 · 1 号位/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '不存在关键词' } });
    expect(screen.getByText(/暂无符合 PVE 补强条件/)).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });

    // 3. 满属性多有效胚子页签
    fireEvent.click(screen.getByRole('tab', { name: '满属性多有效胚子 (1)' }));
    expect(screen.getByText('满4腿·4有效（攻暴爆速）')).toBeTruthy();
    fireEvent.change(search, { target: { value: '通用攻暴输出' } });
    expect(screen.getByText(/隐念 · 6 号位/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: '关闭' })[0]);
    expect(onClose).toHaveBeenCalled();
  });
});
