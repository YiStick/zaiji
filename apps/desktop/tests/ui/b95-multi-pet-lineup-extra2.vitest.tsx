/** @file 补齐 LineupFlowPanel、LineupShikigamiInspector、LineupSlotCard 与 LineupShikigamiSkillFields 边界分支。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LineupFlowPanel } from '../../src/features/lineup-configurations/components/LineupFlowPanel';
import { LineupShikigamiInspector } from '../../src/features/lineup-configurations/components/LineupShikigamiInspector';
import { LineupShikigamiSkillFields } from '../../src/features/lineup-configurations/components/LineupShikigamiSkillFields';
import { LineupSlotCard } from '../../src/features/lineup-configurations/components/LineupSlotCard';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { createEmptyShikigamiSlot } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { ShikigamiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

describe('b95 lineup 流程节点、槽位卡与式神练度技能边缘分支', () => {
  it('覆盖 LineupFlowPanel 未知槽位、空槽位默认阴阳师、空标记回退与编辑完成切换', () => {
    const baseVariant = createBuiltinLineupDocuments()[0].variants[0];
    const onChangeSteps = vi.fn();
    const emptyVariant = {
      ...baseVariant,
      slots: [],
      flowSteps: [
        {
          id: 'step-1',
          wave: 'P1',
          actorSlotId: 'missing-slot',
          action: '普攻',
          targetMark: '',
          condition: '',
          detail: '细节',
        },
      ],
    };
    render(<LineupFlowPanel variant={emptyVariant} onChangeSteps={onChangeSteps} />);
    expect(screen.getByText('全自动')).toBeTruthy();

    // 点击编辑展开，再点击完成收起。
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('button', { name: '完成' }));

    // 空 slots 新增流程节点默认使用 onmyoji。
    fireEvent.click(screen.getByRole('button', { name: '+ 添加流程节点' }));
    const nextSteps = onChangeSteps.mock.calls[0][0] as { actorSlotId: string }[];
    expect(nextSteps.at(-1)?.actorSlotId).toBe('onmyoji');
  });

  it('覆盖 LineupSlotCard 空槽位返回 null 与键盘 Enter/Space/Escape 分支', () => {
    const onSelect = vi.fn();
    const empty = render(
      <LineupSlotCard
        variant="studio"
        speedRank={1}
        selected={false}
        slotIndex={0}
        onSelect={onSelect}
      />,
    );
    expect(empty.container.firstChild).toBeNull();
    empty.unmount();

    const slot: ShikigamiSlotConfig = { ...createEmptyShikigamiSlot(1), heroId: 311 };
    render(
      <LineupSlotCard
        variant="studio"
        speedRank={1}
        selected={false}
        slotIndex={0}
        slot={slot}
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole('button');
    fireEvent.keyDown(card, { key: 'Enter' });
    fireEvent.keyDown(card, { key: ' ' });
    fireEvent.keyDown(card, { key: 'Tab' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('覆盖 LineupShikigamiInspector 非法星级/等级回退与 LineupShikigamiSkillFields 超长技能数组及空输入回退', () => {
    let current: ShikigamiSlotConfig = {
      ...createEmptyShikigamiSlot(1),
      heroId: null,
      star: 9,
      level: 40,
      skills: [1, 1, 1, 1, 1],
    };
    render(
      <LineupShikigamiInspector
        slot={current}
        onChange={(updater) => {
          current = updater(current);
        }}
        onPickSoul={vi.fn()}
        onPickSubstitute={vi.fn()}
        onSendSingleCalc={vi.fn()}
      />,
    );
    selectChoiceOption('式神星级', '6★');
    expect(current.star).toBe(6);

    const lvInput = screen.getByLabelText('式神等级');
    commitNumberInput(lvInput, 0);
    expect(current.level).toBe(1);

    // 独立渲染 5 技能无图鉴回退，验证第 5 格标题“技5”与非法技能等级输入回退 1。
    let skillSlot: ShikigamiSlotConfig = {
      ...createEmptyShikigamiSlot(2),
      heroId: null,
      skills: [2, 3, 4, 5, 2],
    };
    const skView = render(
      <LineupShikigamiSkillFields
        slot={skillSlot}
        onChange={(updater) => {
          skillSlot = updater(skillSlot);
        }}
      />,
    );
    expect(screen.getAllByText('技5').length).toBeGreaterThanOrEqual(2);
    const firstSkillInput = within(skView.container).getByLabelText('普攻技能等级');
    commitNumberInput(firstSkillInput, '');
    expect(skillSlot.skills[0]).toBe(1);
  });
});
