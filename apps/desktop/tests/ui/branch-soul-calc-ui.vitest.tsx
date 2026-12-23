/** @file 补齐单人工作台结果面板、基线差值对比条与整队 Hook 边界分支覆盖。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { BaselineCompareBar } from '../../src/features/soul-calculator/components/BaselineCompareBar';
import { WorkbenchResultPanel } from '../../src/features/soul-calculator/components/WorkbenchResultPanel';
import { useTeamCalculator } from '../../src/features/soul-calculator/hooks/useTeamCalculator';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import type { LoadoutImprovement } from '../../src/features/soul-calculator/model/loadout-improvement';
import type { CachedCalculation } from '../../src/features/soul-calculator/model/result-cache';
import { selectChoiceOption } from './ui-test-helpers';

/** 构造最小缓存计算结果。@param patch 覆写字段。@returns CachedCalculation。 */
function mkLast(patch: Partial<CachedCalculation>): CachedCalculation {
  return {
    version: 1,
    computedAt: '2026-12-01T00:00:00Z',
    accountLabel: '角色A',
    heroLabel: '须佐之男',
    metric: 'critDamage',
    signature: 'sig',
    conditions: ['条件1'],
    outcome: {
      result: {
        pieces: [{ uid: undefined, suitId: 300048, equipId: 110006, strongLevel: 15 }],
        panel: { ...blankPanel, crit: 1, critDamage: 2.8, attack: 9000 },
        value: 2.8,
      },
      checked: 120,
      truncated: true,
      incomplete: 0,
    },
    ...patch,
  };
}

describe('soul-calculator 结果工作台、基线对比与整队 Hook 分支覆盖', () => {
  it('WorkbenchResultPanel 与 BaselineCompareBar 覆盖截断/缺属性/未持久化/百分比与正负差值分支', () => {
    const onCancel = vi.fn();
    const onBaseline = vi.fn();
    const compPos = {
      delta: 0.15,
      changedPieces: 2,
      panelDelta: { attack: 500, speed: -3.2, crit: 0, critDamage: 0.12 },
    } as unknown as LoadoutImprovement;

    const { rerender } = render(
      <WorkbenchResultPanel
        busy
        progress={null}
        onCancel={onCancel}
        last={mkLast({})}
        changed={false}
        persisted={false}
        selectedIndex={5}
        onSelectIndex={vi.fn()}
        baselineOptions={[{ id: 'b1', label: '预设1', matchesHero: true, pieces: [] }]}
        baselineId="b1"
        onBaselineChange={onBaseline}
        comparison={compPos}
        onOpenDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/正在精确搜索/)).toBeTruthy();
    expect(screen.getByText(/达到 100 万分支上限/)).toBeTruthy();
    expect(screen.getByText(/本地存储不可用/)).toBeTruthy();
    expect(screen.getByText(/更换 2 件/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '停止计算' }));
    expect(onCancel).toHaveBeenCalled();

    /** 截断无解、缺属性提示与未知指标回退。 */
    rerender(
      <WorkbenchResultPanel
        busy={false}
        progress={null}
        onCancel={onCancel}
        last={mkLast({
          metric: 'unknown' as unknown as CachedCalculation['metric'],
          outcome: { result: null, results: [], checked: 1000, truncated: true, incomplete: 0 },
        })}
        changed
        persisted
        selectedIndex={0}
        onSelectIndex={vi.fn()}
        baselineOptions={[]}
        baselineId=""
        onBaselineChange={onBaseline}
        comparison={null}
        onOpenDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/达到搜索上限且暂未找到达标方案/)).toBeTruthy();
    expect(screen.getByText('没有找到符合条件的方案')).toBeTruthy();

    rerender(
      <WorkbenchResultPanel
        busy={false}
        progress={null}
        onCancel={onCancel}
        last={mkLast({
          outcome: { result: null, results: [], checked: 10, truncated: false, incomplete: 3 },
        })}
        changed={false}
        persisted
        selectedIndex={0}
        onSelectIndex={vi.fn()}
        baselineOptions={[]}
        baselineId=""
        onBaselineChange={onBaseline}
        comparison={null}
        onOpenDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/有 3 件御魂属性缺失/)).toBeTruthy();

    /** BaselineCompareBar 单独覆盖负 delta、非百分比指标与切换选择回调。 */
    const { container: compareContainer } = render(
      <BaselineCompareBar
        baselineOptions={[{ id: 'b2', label: '方案2', matchesHero: false, pieces: [] }]}
        baselineId=""
        onBaselineChange={onBaseline}
        comparison={
          {
            delta: -120,
            changedPieces: 4,
            panelDelta: { attack: -200, speed: 5, crit: -0.05, critDamage: 0 },
          } as unknown as LoadoutImprovement
        }
        metricIsPercent={false}
      />,
    );
    selectChoiceOption('选择对比基线方案', '方案2', compareContainer);
    expect(onBaseline).toHaveBeenCalledWith('b2');
  });

  it('useTeamCalculator 覆盖成员增删上下限保护、单成员禁止加关系与导入边界分支', () => {
    const emptyAccount = { data: { souls: [] } } as unknown as AccountReadState;
    const { result } = renderHook(() => useTeamCalculator(emptyAccount));

    /** 加满 5 人后再点添加保持 5 人上限。 */
    act(() => {
      result.current.addMember();
      result.current.addMember();
      result.current.addMember();
      result.current.addMember();
    });
    expect(result.current.members).toHaveLength(5);

    /** 依次删到只剩 1 人后，再次删除与新增跨成员关系均安全跳过。 */
    const idsToDrop = result.current.members.slice(1).map((m) => m.id);
    act(() => {
      for (const id of idsToDrop) result.current.removeMember(id);
    });
    act(() => {
      const onlyId = result.current.members[0].id;
      result.current.removeMember(onlyId);
      result.current.addRelation();
      result.current.moveMember(onlyId, -1);
      result.current.calculateTeam();
    });
    expect(result.current.members).toHaveLength(1);
    expect(result.current.relations).toHaveLength(0);

    /** 导入含 excludeInPlan 与空 members 的载荷覆盖默认回退分支。 */
    act(() => {
      result.current.importFromHandoff({
        version: 1,
        createdAt: '2026-12-01T00:00:00Z',
        source: 'lineup-configurations',
        mode: 'team',
        lineupTitle: '空成员测试',
        members: [],
        relations: [],
      });
    });
    expect(result.current.activeMember).toBeNull();
  });
});
