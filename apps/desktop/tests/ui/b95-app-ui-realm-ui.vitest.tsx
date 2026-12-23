/** @file 覆盖结界卡合成缺失方案弹框与顺序冲突弹框的空态、名称兜底与交互分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSynthesisMissingRecipes } from '../../src/features/realm-card-synthesis/components/GameSynthesisMissingRecipes';
import { GameSynthesisOrderConflictsDialog } from '../../src/features/realm-card-synthesis/components/GameSynthesisOrderConflictsDialog';
import { CARD_TYPE } from '../../src/features/realm-card-synthesis/model/synthesis-card-types';
import { buildSynthesisInventory } from '../../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../../src/features/realm-card-synthesis/model/synthesis-plan';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('结界卡缺失方案与顺序冲突弹框边界分支', () => {
  it('GameSynthesisMissingRecipes 覆盖空列表、无方案名、斗鱼主目标及星级区间格式化', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <GameSynthesisMissingRecipes
        missing={[]}
        hasPlan={false}
        stock={null}
        onSelect={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('当前库存没有可排的配方。')).toBeTruthy();

    rerender(
      <GameSynthesisMissingRecipes
        missing={[]}
        hasPlan
        stock={null}
        onSelect={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('现有方案已覆盖本批配方。')).toBeTruthy();

    const prefs = { target: 'fish' as const, strategy: 'six-star' as const, keepOther: true };
    const stock = buildSynthesisInventory(
      [
        { uid: 'v5', itemId: 200015 },
        { uid: 'v4a', itemId: 200014 },
        { uid: 'v4b', itemId: 200014 },
      ],
      prefs,
    )!;
    const plan = buildSynthesisPlan(stock, prefs);
    const onSelect = vi.fn();
    rerender(
      <GameSynthesisMissingRecipes
        hasPlan
        stock={stock}
        target="fish"
        onSelect={onSelect}
        onClose={onClose}
        missing={[
          {
            order: 1,
            step: plan.steps[0],
            sourceIndex: 0,
            targetSlots: [
              { star: 5, types: [CARD_TYPE.umbrella] },
              { star: 4, types: [CARD_TYPE.umbrella] },
              { star: 4, types: [CARD_TYPE.umbrella] },
            ],
            originallyMissing: true,
          },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: '改第 1 条' })).toBeTruthy();
    expect(screen.getAllByText(/5–6 星/).length).toBeGreaterThan(0);

    rerender(
      <GameSynthesisMissingRecipes
        hasPlan
        stock={stock}
        target="fish"
        schemes={[
          {
            name: '',
            slots: [
              { star: 5, types: [CARD_TYPE.umbrella] },
              { star: 4, types: [CARD_TYPE.umbrella] },
              { star: 4, types: [CARD_TYPE.umbrella] },
            ],
          },
        ]}
        onSelect={onSelect}
        onClose={onClose}
        missing={[
          {
            order: 1,
            step: plan.steps[0],
            sourceIndex: 0,
            targetSlots: null,
            originallyMissing: true,
          },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: '改第 1 条 · 未命名方案' })).toBeTruthy();
  });

  it('GameSynthesisOrderConflictsDialog 覆盖空冲突态、缺名称/未命名方案与点击看第 1 条', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <GameSynthesisOrderConflictsDialog conflicts={[]} onSelect={onSelect} onClose={onClose} />,
    );
    expect(screen.getByText(/未检测到逆序抢料冲突/)).toBeTruthy();

    rerender(
      <GameSynthesisOrderConflictsDialog
        conflicts={[
          {
            earlierIndex: 0,
            laterIndex: 1,
            pool: 'taiyin',
            sharedStars: [5],
            message: 'msg',
          },
        ]}
        schemes={[
          {
            name: '',
            slots: [
              { star: 5, types: [1] },
              { star: 4, types: [1] },
              { star: 4, types: [1] },
            ],
          },
        ]}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );
    expect(screen.getByText(/第 1 条（未命名方案）/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '看第 1 条' }));
    expect(onSelect).toHaveBeenCalledWith(0);
    expect(onClose).toHaveBeenCalled();
  });
});
