/** @file 覆盖御魂分析/计算器高价值 Hook、弹窗与槽位分布/关系编辑器未覆盖函数与分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SpeedSlotDistribution } from '../../src/features/soul-analysis/components/SpeedSlotDistribution';
import { CalculatorDialog } from '../../src/features/soul-calculator/components/CalculatorDialog';
import { TeamRelationEditor } from '../../src/features/soul-calculator/components/TeamRelationEditor';
import { createTeamMemberDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import { useHeroSelection } from '../../src/features/soul-calculator/hooks/useHeroSelection';
import { useLineupHandoff } from '../../src/features/soul-calculator/hooks/useLineupHandoff';
import { publishLineupHandoff } from '../../src/features/soul-calculator/services/lineup-handoff';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { commitNumberInput } from './ui-test-helpers';

describe('soul-calculator / soul-analysis 补充 Hook 与小型 UI 组件分支', () => {
  it('useHeroSelection 覆盖 loadFromAccount 与非切式神更新分支', () => {
    const account = {
      heroes: [{ heroId: 300, star: 6, level: 40, awake: 1 }],
    } as unknown as AccountSnapshot;
    const { result } = renderHook(() => useHeroSelection(account));
    act(() => {
      result.current.select({ name: '' });
    });
    act(() => {
      result.current.loadFromAccount();
      result.current.select({ level: 35 });
    });
    expect(result.current.selection.level).toBe(35);
  });

  it('useLineupHandoff 覆盖同窗口自定义事件订阅、consume 与 dismiss 清空', () => {
    const { result } = renderHook(() => useLineupHandoff());
    act(() => {
      publishLineupHandoff({
        version: 1,
        createdAt: '2026-01-01T00:00:00Z',
        source: 'manual',
        mode: 'single',
        lineupTitle: '测试交接',
        members: [
          {
            id: 'm1',
            heroName: '阿修罗',
            star: 6,
            level: 40,
            awake: 'awake',
            metric: 'damage',
            sets: [],
            mainAttrs: {},
            constraints: [],
          },
        ],
        relations: [],
      });
    });
    expect(result.current.pending?.lineupTitle).toBe('测试交接');
    act(() => {
      result.current.dismiss();
    });
    expect(result.current.pending).toBeNull();
  });

  it('CalculatorDialog 覆盖 wide 样式与 Escape 关闭事件回调', () => {
    const onClose = vi.fn();
    render(
      <CalculatorDialog wide title="宽弹框" onClose={onClose}>
        <div>内容</div>
      </CalculatorDialog>,
    );
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.className).toContain('calculator-dialog-wide');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('SpeedSlotDistribution 与 TeamRelationEditor 覆盖空分布、零极速与空 scale/offset 回退', () => {
    const { rerender } = render(<SpeedSlotDistribution slotStats={[]} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);

    rerender(
      <SpeedSlotDistribution
        slotStats={[
          {
            position: 1,
            maxSubSpeed: 0,
            fullSpeedCount: 0,
            true17Count: 0,
            fake17Count: 0,
            true16Count: 0,
          },
          {
            position: 3,
            maxSubSpeed: 0,
            fullSpeedCount: 0,
            true17Count: 0,
            fake17Count: 0,
            true16Count: 0,
          },
        ]}
      />,
    );
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);

    const m1 = createTeamMemberDraft('s1', '千姬', 'speed');
    const m2 = createTeamMemberDraft('s2', '须佐之男', 'damage');
    const onUpdate = vi.fn();
    render(
      <TeamRelationEditor
        members={[m1, m2]}
        relations={[
          { left: 's1', leftStat: 'speed', right: 's2', rightStat: 'speed', operator: 'gt' },
        ]}
        excludePresets={false}
        onExcludePresetsChange={vi.fn()}
        onAdd={vi.fn()}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        onGenerateSpeedChain={vi.fn()}
      />,
    );
    commitNumberInput(screen.getByLabelText('关系 1 系数'), '0');
    commitNumberInput(screen.getByLabelText('关系 1 偏移'), '5');
    commitNumberInput(screen.getByLabelText('关系 1 系数'), '1.2');
    commitNumberInput(screen.getByLabelText('关系 1 偏移'), '');
    expect(onUpdate).toHaveBeenCalledTimes(4);
  });
});
