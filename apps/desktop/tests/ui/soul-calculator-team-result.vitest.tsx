/** @file 覆盖整队防抢占结果总览面板的进度取消、无解诊断与成员切换预警分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TeamResultPanel } from '../../src/features/soul-calculator/components/TeamResultPanel';
import { createInitialTeamDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import { blankPanel } from '../../src/features/soul-calculator/model/config';
import type { TeamSearchOutcome } from '../../src/features/soul-calculator/model/team-search';

describe('TeamResultPanel 防抢占结果总览', () => {
  it('覆盖待命、计算进度取消、无解诊断与最优结果成员切换及伪满暴预警', () => {
    const members = createInitialTeamDraft();
    const onCancel = vi.fn();
    const onSelect = vi.fn();
    const { rerender } = render(
      <TeamResultPanel
        lineupTitle="魂土双修"
        members={members}
        busy={true}
        progress={{
          phase: 'residual',
          memberIndex: 0,
          totalMembers: 2,
          memberName: members[0].heroName,
          visited: 12,
          checked: 8,
        }}
        onCancel={onCancel}
        outcome={null}
        selectedResultId=""
        onSelectResultId={onSelect}
      />,
    );
    expect(screen.getByText(/冲突残余库存补搜/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '停止计算' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    const noSol: TeamSearchOutcome = {
      allocation: {
        status: 'no-solution-in-pools',
        scope: 'candidate-pools',
        selected: [],
        visited: 5,
        truncated: false,
        reasons: ['冲突过多'],
        rejected: 0,
        limitedPools: 0,
        unboundedTasks: [],
      },
      memberSummaries: [
        {
          id: members[0].id,
          name: members[0].heroName,
          candidateCount: 0,
          checked: 10,
          truncated: false,
          incomplete: 0,
        },
      ],
      usedResidualExpansion: true,
    };
    rerender(
      <TeamResultPanel
        lineupTitle="魂土双修"
        members={members}
        busy={false}
        progress={null}
        onCancel={onCancel}
        outcome={noSol}
        selectedResultId=""
        onSelectResultId={onSelect}
      />,
    );
    expect(screen.getByText(/候选诊断/)).toBeTruthy();
    expect(screen.getByText(/冲突过多/)).toBeTruthy();

    const solved: TeamSearchOutcome = {
      allocation: {
        status: 'optimal-in-pools',
        scope: 'candidate-pools',
        visited: 20,
        truncated: false,
        reasons: [],
        rejected: 0,
        limitedPools: 0,
        unboundedTasks: [],
        selected: [
          {
            status: 'valid',
            profileId: members[0].id,
            snapshotId: 'snap-1',
            scope: 'panel',
            score: 26500,
            reasons: [],
            panel: { ...blankPanel, attack: 9000, speed: 158, crit: 0.996, critDamage: 2.8 },
            pieces: [1, 2, 3, 4, 5, 6].map((pos) => ({
              uid: `p-${pos}`,
              suitId: 300048,
              equipId: 100006 + pos * 10000,
              strongLevel: 15,
            })),
            uids: ['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6'],
          },
        ],
      },
      memberSummaries: [],
      usedResidualExpansion: false,
    };
    rerender(
      <TeamResultPanel
        lineupTitle="魂土双修"
        members={members}
        busy={false}
        progress={null}
        onCancel={onCancel}
        outcome={solved}
        selectedResultId={members[0].id}
        onSelectResultId={onSelect}
      />,
    );
    expect(screen.getByText(/零冲突已核验/)).toBeTruthy();
    expect(screen.getByText(/伪满暴预警/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab'));
    expect(onSelect).toHaveBeenCalledWith(members[0].id);
  });
});
