/** @file 覆盖整队成员编辑器与跨成员配速关系编辑器的全部交互分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TeamMemberEditor } from '../../src/features/soul-calculator/components/TeamMemberEditor';
import { TeamRelationEditor } from '../../src/features/soul-calculator/components/TeamRelationEditor';
import { createInitialTeamDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import type { TeamRelation } from '../../src/features/soul-calculator/model/evaluation-types';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

describe('TeamMemberEditor 与 TeamRelationEditor', () => {
  it('TeamMemberEditor 覆盖成员增删排序、式神切换与仅六星/+15/未装备开关', () => {
    const members = createInitialTeamDraft();
    const onSelect = vi.fn();
    const onAdd = vi.fn();
    const onRemove = vi.fn();
    const onMove = vi.fn();
    const onUpdate = vi.fn();

    render(
      <TeamMemberEditor
        members={members}
        activeMember={members[0]}
        onSelect={onSelect}
        onAdd={onAdd}
        onRemove={onRemove}
        onMove={onMove}
        onUpdate={onUpdate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /添加式神/ }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`下移 ${members[0].heroName}`) }),
    );
    expect(onMove).toHaveBeenCalledWith(members[0].id, 1);
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`上移 ${members[1].heroName}`) }),
    );
    expect(onMove).toHaveBeenCalledWith(members[1].id, -1);
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`移除 ${members[1].heroName}`) }),
    );
    expect(onRemove).toHaveBeenCalledWith(members[1].id);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`#2 ${members[1].heroName}`) }));
    expect(onSelect).toHaveBeenCalledWith(members[1].id);

    selectChoiceOption('选择成员式神', /^天照/);
    fireEvent.click(screen.getByLabelText('仅六星'));
    fireEvent.click(screen.getByLabelText('仅强化 +15'));
    fireEvent.click(screen.getByLabelText('仅未装备'));
    expect(onUpdate).toHaveBeenCalledWith(members[0].id, { heroName: '天照' });
    expect(onUpdate).toHaveBeenCalledWith(members[0].id, { sixStarOnly: true });
    expect(onUpdate).toHaveBeenCalledWith(members[0].id, { maxLevel: false });
    expect(onUpdate).toHaveBeenCalledWith(members[0].id, { unequippedOnly: true });
  });

  it('TeamRelationEditor 覆盖空关系、生成配速链、全队过滤开关及关系字段编辑删除', () => {
    const members = createInitialTeamDraft();
    const onExclude = vi.fn();
    const onAdd = vi.fn();
    const onUpdate = vi.fn();
    const onRemove = vi.fn();
    const onGen = vi.fn();

    const { rerender } = render(
      <TeamRelationEditor
        members={members}
        relations={[]}
        excludePresets={false}
        onExcludePresetsChange={onExclude}
        onAdd={onAdd}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onGenerateSpeedChain={onGen}
      />,
    );
    expect(screen.getByText(/暂未设置跨成员速度或攻击关系/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/全队统一排除/));
    fireEvent.click(screen.getByRole('button', { name: '按顺序生成配速链' }));
    fireEvent.click(screen.getByRole('button', { name: /添加关系/ }));
    expect(onExclude).toHaveBeenCalledWith(true);
    expect(onGen).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledTimes(1);

    const rels: TeamRelation[] = [
      {
        left: members[0].id,
        leftStat: 'speed',
        right: members[1].id,
        rightStat: 'speed',
        operator: 'gt',
        scale: 1,
        offset: 0,
      },
    ];
    rerender(
      <TeamRelationEditor
        members={members}
        relations={rels}
        excludePresets={true}
        onExcludePresetsChange={onExclude}
        onAdd={onAdd}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onGenerateSpeedChain={onGen}
      />,
    );
    selectChoiceOption('关系 1 左侧式神', members[1].heroName);
    selectChoiceOption('关系 1 左侧属性', '攻击');
    selectChoiceOption('关系 1 右侧式神', members[0].heroName);
    selectChoiceOption('关系 1 右侧属性', '攻击');
    selectChoiceOption('关系 1 比较方式', '大于等于 (≥)');
    commitNumberInput(screen.getByLabelText('关系 1 系数'), '1.1');
    commitNumberInput(screen.getByLabelText('关系 1 偏移'), '5');
    fireEvent.click(screen.getByLabelText('删除关系 1'));
    expect(onUpdate).toHaveBeenCalled();
    expect(onRemove).toHaveBeenCalledWith(0);
  });
});
