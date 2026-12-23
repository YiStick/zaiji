/** @file 验证阴阳师/英杰检查器与共享槽位卡沉浸模式调序及键盘选中交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LineupOnmyojiInspector } from '../../src/features/lineup-configurations/components/LineupOnmyojiInspector';
import { LineupSlotCard } from '../../src/features/lineup-configurations/components/LineupSlotCard';
import {
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from '../../src/features/lineup-configurations/model/lineup-constants';
import type { OnmyojiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { commitNumberInput } from './ui-test-helpers';

describe('LineupOnmyojiInspector 与 LineupSlotCard 交互', () => {
  it('覆盖主角切换、技能与契灵术印配置、沉浸调序与键盘回车选中', () => {
    let onmyoji: OnmyojiSlotConfig = {
      ...createDefaultOnmyojiSlot(),
      hunlingId: 1,
      hunlingMarks: [8, 5],
    };
    const onOnmyojiChange = vi.fn((updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => {
      onmyoji = updater(onmyoji);
    });
    const onPickHunling = vi.fn();

    render(
      <LineupOnmyojiInspector
        onmyoji={onmyoji}
        onChange={onOnmyojiChange}
        onPickHunling={onPickHunling}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '神乐' }));
    expect(onmyoji.roleId).toBe(11);
    expect(screen.queryByRole('button', { name: /锁四/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^锁二/ }));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onmyoji.hunlingShiny).toBe(true);
    commitNumberInput(screen.getByLabelText('主角速度基准'), 132);
    expect(onmyoji.speed).toBe(132);
    fireEvent.click(screen.getByRole('button', { name: '清除' }));
    expect(onmyoji.hunlingId).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: '主角槽位备注' }), {
      target: { value: '星灭切盾' },
    });
    expect(onmyoji.note).toBe('星灭切盾');

    const onSelect = vi.fn();
    const onMoveSlot = vi.fn();
    const slot = {
      ...createEmptyShikigamiSlot(2),
      heroId: 330,
      note: '高爆伤',
      substitutes: [219],
    };
    const { container } = render(
      <LineupSlotCard
        variant="immersive"
        speedRank={2}
        selected
        slotIndex={1}
        slot={slot}
        health={{
          slotId: slot.id,
          status: 'warning',
          label: '练度待提升',
          detail: '',
          ownedStar: 5,
          ownedSkills: null,
        }}
        onSelect={onSelect}
        onMoveSlot={onMoveSlot}
      />,
    );
    const card = container.querySelector('.lc-slot-card') as HTMLElement;
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(slot.id);
    fireEvent.click(screen.getByRole('button', { name: /左移/ }));
    expect(onMoveSlot).toHaveBeenCalledWith(1, -1);
    fireEvent.click(screen.getByRole('button', { name: /右移/ }));
    expect(onMoveSlot).toHaveBeenCalledWith(1, 1);
  });
});
