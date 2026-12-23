/** @file 验证碎片网格与阵容槽位卡改用 @zaiji/game-assets RarityBadge，且皮肤碎片保留所属式神文本。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FragmentGrid } from '../../src/features/account-read/components/FragmentGrid';
import { LineupSlotCard } from '../../src/features/lineup-configurations/components/LineupSlotCard';

describe('碎片网格与阵容槽位卡 RarityBadge 适配', () => {
  it('式神碎片与式神槽位渲染 RarityBadge，未知稀有度与皮肤碎片保持诚实文本', () => {
    const { container } = render(
      <>
        <FragmentGrid
          rows={[
            { id: 1, name: '不知火', rarity: 'SSR', amount: 12 },
            { id: 2, name: '未知碎片', rarity: null, amount: 3 },
          ]}
        />
        <FragmentGrid skin rows={[{ id: 3, name: '蝶步韶华', rarity: '不知火', amount: 20 }]} />
        <LineupSlotCard
          variant="studio"
          speedRank={1}
          selected={false}
          slotIndex={0}
          slot={{
            id: 'slot-1',
            heroId: 335,
            alias: '主输出',
            star: 6,
            level: 40,
            awake: true,
            skills: [5, 5, 5],
            aiSkill: 'auto',
            soul: {
              enabled: true,
              pattern: '4+2',
              mainSetId: '300010',
              subSetId: null,
              twoPieceEffect: null,
              main2: ['attackRate'],
              main4: ['attackRate'],
              main6: ['critDamage'],
              metricId: 1,
              targetScore: null,
              highestStat: null,
              bounds: [],
              extra: {},
              sixStarOnly: true,
              maxLevelOnly: true,
            },
            substitutes: [],
            note: '',
          }}
          onSelect={vi.fn()}
        />
      </>,
    );

    expect(container.querySelectorAll('.z-rarity-emblem').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.lc-rarity-pill')).toBeNull();
    expect(screen.getByText('稀有度未知', { selector: '.fragment-rarity' })).toBeTruthy();
    expect(screen.getByText('不知火', { selector: '.fragment-rarity' })).toBeTruthy();
  });
});
