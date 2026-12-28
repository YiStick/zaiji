/** @file 验证阵容配置右侧检查器的真实技能数量/锁联动、阴阳师去锁四、3 层全量计算属性与卡片摘要。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LineupOnmyojiInspector } from '../../src/features/lineup-configurations/components/LineupOnmyojiInspector';
import { LineupShikigamiInspector } from '../../src/features/lineup-configurations/components/LineupShikigamiInspector';
import { LineupSlotCard } from '../../src/features/lineup-configurations/components/LineupSlotCard';
import {
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from '../../src/features/lineup-configurations/model/lineup-constants';
import type {
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
} from '../../src/features/lineup-configurations/model/lineup-types';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

/** 渲染受控式神检查器，返回当前状态读取与重渲染辅助函数。 */
function mountInspector(initial: ShikigamiSlotConfig) {
  let state = initial;
  const noop = vi.fn();
  const update = (updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => {
    state = updater(state);
  };
  const makeNode = () => (
    <LineupShikigamiInspector
      slot={state}
      onChange={update}
      onPickSoul={noop}
      onPickSubstitute={noop}
      onSendSingleCalc={noop}
    />
  );
  const view = render(makeNode());
  return {
    getSlot: () => state,
    sync: () => view.rerender(makeNode()),
    unmount: view.unmount,
  };
}

describe('式神技能锁动态联动与 3 层全量计算属性', () => {
  it('瑶音紧那罗(579)过滤二技能被动且无锁四，兼容回显历史非法锁并支持星级/等级/觉醒切换', async () => {
    const ctrl = mountInspector({
      ...createEmptyShikigamiSlot(1),
      heroId: 579,
      awake: true,
      skills: [1, 5, 5],
      aiSkill: 's4',
    });

    await waitFor(() => expect(screen.getByText(/不可锁被动：.*与世同奏/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /^锁二/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^锁四/ })).toBeNull();
    expect(screen.getByRole('button', { name: /锁普攻.*浴音而生/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /锁三.*世间之曲/ })).toBeTruthy();
    expect(screen.getByText('兼容:锁四')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /锁三.*世间之曲/ }));
    expect(ctrl.getSlot().aiSkill).toBe('s3');

    // 验证练度区采用两行双列结构（第 1 行多号机+星级，第 2 行等级+觉醒），避免窄栏拥挤重叠。
    const trainingRows = document.querySelectorAll('.lc-field-group:first-child .lc-field-row-2');
    expect(trainingRows.length).toBe(2);
    expect(document.querySelector('.lc-train-row')).toBeNull();

    selectChoiceOption('式神星级', '5★');
    expect(ctrl.getSlot().star).toBe(5);
    expect(ctrl.getSlot().level).toBe(35);
    commitNumberInput(screen.getByLabelText('式神等级'), 30);
    expect(ctrl.getSlot().level).toBe(30);
    fireEvent.click(screen.getByRole('checkbox', { name: '觉醒' }));
    expect(ctrl.getSlot().awake).toBe(false);

    ctrl.sync();
    expect(screen.queryByText('兼容:锁四')).toBeNull();
  });

  it('雪御前(591)显示普攻/锁二/锁三无锁四；座敷童子(205)按真实 3 级上限钳位技能等级', async () => {
    const xue = mountInspector({
      ...createEmptyShikigamiSlot(1),
      heroId: 591,
      awake: true,
      skills: [5, 5, 5],
      aiSkill: 'auto',
    });
    await waitFor(() => expect(screen.getByRole('button', { name: /锁二.*龙胆·绽/ })).toBeTruthy());
    expect(screen.getByRole('button', { name: /锁三.*千雪·斩/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^锁四/ })).toBeNull();
    xue.unmount();

    const zashiki = mountInspector({
      ...createEmptyShikigamiSlot(2),
      heroId: 205,
      awake: true,
      skills: [1, 3, 3],
      aiSkill: 's3',
    });
    await waitFor(() => expect(screen.getAllByText('/3').length).toBeGreaterThanOrEqual(2));
    commitNumberInput(screen.getByLabelText('三技技能等级'), 5);
    expect(zashiki.getSlot().skills[2]).toBe(3);
  });

  it('阴阳师移除锁四仅展示携技锁；3 层全量属性支持 15 项指标、增伤、满暴、动态限制与 11 项额外加成', () => {
    let onmyoji: OnmyojiSlotConfig = { ...createDefaultOnmyojiSlot(), aiSkill: 's4' };
    const { unmount } = render(
      <LineupOnmyojiInspector
        onmyoji={onmyoji}
        onChange={(u) => {
          onmyoji = u(onmyoji);
        }}
        onPickHunling={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /^锁四/ })).toBeNull();
    expect(screen.getByText('兼容:锁四')).toBeTruthy();
    expect(screen.getByRole('button', { name: /锁二.*言灵·星/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /锁三.*符咒·灭/ })).toBeTruthy();
    unmount();

    const ctrl = mountInspector({
      ...createEmptyShikigamiSlot(1),
      heroId: 591,
      skills: [1, 5, 5],
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '计入套装/首领对怪增伤' }));
    ctrl.sync();
    expect(ctrl.getSlot().soul.damageBonusMode).toBe('with-set-bonus');
    expect((screen.getByLabelText(/狂骨计算鬼火数/) as HTMLInputElement).value).toBe('8');
    commitNumberInput(screen.getByLabelText(/狂骨计算鬼火数/), 6);
    expect(ctrl.getSlot().soul.kyokotsuOrbs).toBe(6);

    fireEvent.click(screen.getByRole('button', { name: '满暴' }));
    commitNumberInput(screen.getByLabelText('目标指标下限'), 24000);
    fireEvent.click(screen.getByRole('button', { name: '＋ 添加面板/指标限制' }));
    ctrl.sync();
    commitNumberInput(screen.getByLabelText('限制 1 下限'), 9000);
    commitNumberInput(screen.getByLabelText('额外固定生命'), 1200);
    ctrl.sync();
    commitNumberInput(screen.getByLabelText('额外固定防御'), 300);
    fireEvent.click(screen.getByLabelText('排除预设占用'));

    const latest = ctrl.getSlot();
    expect(latest.soul.targetScore).toBe(24000);
    expect(latest.soul.extra.hpFlat).toBe(1200);
    expect(latest.soul.extra.defenseFlat).toBe(300);
    expect(latest.soul.excludeOccupied).toBe(true);

    /** 槽位卡实时呈现攻击门槛、目标下限、额外项数与含增伤徽标。 */
    render(
      <LineupSlotCard
        variant="studio"
        speedRank={1}
        selected={false}
        slotIndex={0}
        slot={latest}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('暴击≥100%')).toBeTruthy();
    expect(screen.getByText('攻击≥9000')).toBeTruthy();
    expect(screen.getByText('目标≥24000')).toBeTruthy();
    expect(screen.getByText('+2额外')).toBeTruthy();
    expect(screen.getByText('含增伤')).toBeTruthy();
  });
});
