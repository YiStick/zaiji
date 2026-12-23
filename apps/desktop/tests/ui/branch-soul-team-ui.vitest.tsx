/** @file 补齐整队结果面板全部状态/阶段/百分比/空值与切换交互的分支覆盖。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TeamResultPanel } from '../../src/features/soul-calculator/components/TeamResultPanel';
import { createInitialTeamDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import type { TeamSearchOutcome } from '../../src/features/soul-calculator/model/team-search';

/** 构造整队结果对象。@param status 分配状态。@returns TeamSearchOutcome。 */
function mkOutcome(status: TeamSearchOutcome['allocation']['status']): TeamSearchOutcome {
  return {
    snapshotId: 'snap-1',
    allocation: {
      status,
      scope: 'candidate-pools',
      visited: 42,
      truncated: status === 'feasible-in-pools',
      rejected: 1,
      limitedPools: 0,
      unboundedTasks: [],
      reasons: status === 'invalid' ? ['参数非法测试'] : [],
      selected: [
        {
          status: 'valid',
          profileId: 'slot-1',
          snapshotId: 'snap-1',
          scope: 'panel',
          uids: ['u1'],
          pieces: [{ uid: undefined, suitId: 300010, equipId: 110006, strongLevel: 15 }],
          panel: { ...blankPanel, crit: 0.996, critDamage: 2.5, speed: 150 },
          score: 2.5,
          reasons: [],
        },
        {
          status: 'valid',
          profileId: 'orphan-slot',
          snapshotId: 'snap-1',
          scope: 'panel',
          uids: ['u2'],
          pieces: [],
          panel: null,
          score: null,
          reasons: [],
        },
      ],
    },
    elapsedMs: 12,
    pools: [],
  } as unknown as TeamSearchOutcome;
}

describe('TeamResultPanel 全分支覆盖', () => {
  it('覆盖启动线程/各阶段进度、5种分配状态、百分比指标、空得分与缺省成员回退分支', () => {
    const members = createInitialTeamDraft().map((m, i) =>
      i === 0 ? { ...m, metric: 'critDamage' as const } : m,
    );
    const onSelect = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <TeamResultPanel
        lineupTitle="魂王整队"
        members={members}
        busy
        progress={null}
        onCancel={onCancel}
        outcome={null}
        selectedResultId=""
        onSelectResultId={onSelect}
      />,
    );
    expect(screen.getByText('正在启动整队联合配装线程…')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /取消|停止/ }));
    expect(onCancel).toHaveBeenCalled();

    for (const phase of ['candidates', 'residual', 'allocating'] as const) {
      rerender(
        <TeamResultPanel
          lineupTitle="魂王整队"
          members={members}
          busy
          progress={{
            phase,
            memberName: '千姬',
            memberIndex: 0,
            totalMembers: 2,
            visited: 100,
            checked: 20,
          }}
          onCancel={onCancel}
          outcome={null}
          selectedResultId=""
          onSelectResultId={onSelect}
        />,
      );
    }

    for (const status of [
      'optimal-in-pools',
      'feasible-in-pools',
      'no-solution-in-pools',
      'budget-without-solution',
      'invalid',
    ] as const) {
      rerender(
        <TeamResultPanel
          lineupTitle="魂王整队"
          members={members}
          busy={false}
          progress={null}
          onCancel={onCancel}
          outcome={mkOutcome(status)}
          selectedResultId="slot-1"
          onSelectResultId={onSelect}
        />,
      );
    }
    expect(screen.getByText('整队参数或约束关系非法')).toBeTruthy();
    expect(screen.getByText(/orphan-slot/)).toBeTruthy();
    expect(screen.getByText(/—/)).toBeTruthy();
    fireEvent.click(screen.getByText(/orphan-slot/));
    expect(onSelect).toHaveBeenCalledWith('orphan-slot');
  });
});
