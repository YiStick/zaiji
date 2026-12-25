/** @file 验证御魂计算 2.0：SplitPane 双栏、数据驱动六件套筛选与六号位御魂轮盘预览。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SolutionWheelPreview } from '../../src/features/soul-calculator/components/SolutionWheelPreview';
import {
  buildSetRulesForMode,
  detectSetPresetMode,
} from '../../src/features/soul-calculator/hooks/set-mode-helpers';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import { openChoiceMenu } from './ui-test-helpers';

const mockAccount = {
  data: { name: '测试角色', souls: [] },
  snapshots: {},
  activePid: 1,
  selectAccount: vi.fn(),
  historyView: false,
} as unknown as AccountReadState;

describe('W2.4 御魂计算 2.0 顶部横栏三列工作台、六件套与六号位轮盘', () => {
  it('挂载 WorkbenchGrid 加权三列预设，并在六件套模式下按数据清单过滤可选套装', () => {
    const sixRules = buildSetRulesForMode('six-piece', [
      { id: '300048', count: 4, direction: '暴击套' },
    ]);
    expect(detectSetPresetMode(sixRules)).toBe('six-piece');

    const { container } = render(
      <SoulCalculatorPage account={mockAccount} goToReading={vi.fn()} />,
    );
    expect(
      container.querySelector('.z-workbench-columns[data-columns="weighted-3"]'),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '六件套' }));
    const listbox = openChoiceMenu('套装 1');
    // 数据驱动仅保留支持六件套效果的套装（如村正），过滤普通四件套与首领两件套
    expect(within(listbox).getByRole('option', { name: /村正/ })).toBeTruthy();
    expect(within(listbox).queryByRole('option', { name: /破势/ })).toBeNull();
    expect(within(listbox).queryByRole('option', { name: /荒骷髅/ })).toBeNull();
  });

  it('SolutionWheelPreview 展示左弧 1-3 与右弧 4-6 槽位并识别 6 件套与 4+首领2 模式', () => {
    const blankPanel = {
      attack: 8000,
      hp: 14000,
      defense: 600,
      speed: 128,
      crit: 1,
      critDamage: 2.8,
      effectHit: 0,
      effectResist: 0,
    };
    const { rerender } = render(
      <SolutionWheelPreview
        result={{
          value: 22400,
          panel: blankPanel,
          pieces: Array.from({ length: 6 }, (_, i) => ({
            uid: `s-${i}`,
            suitId: 300030,
            name: '破势',
            strongLevel: 15,
            baseAttrs: i === 1 ? { speedAdditionVal: 57 } : { attackAdditionVal: 486 },
          })),
        }}
      />,
    );
    const wheel = screen.getByRole('group', { name: '六号位御魂轮盘' });
    expect(within(wheel).getByText('六件套模式')).toBeTruthy();
    fireEvent.click(within(wheel).getByRole('button', { name: /2号位 破势/ }));
    expect(
      within(wheel)
        .getByRole('button', { name: /2号位 破势/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');

    rerender(
      <SolutionWheelPreview
        result={{
          value: 23000,
          panel: blankPanel,
          pieces: [
            { uid: '1', suitId: 300030, name: '破势', baseAttrs: { attackAdditionVal: 486 } },
            { uid: '2', suitId: 300030, name: '破势', baseAttrs: { attackAdditionRate: 0.55 } },
            { uid: '3', suitId: 300030, name: '破势', baseAttrs: { defenseAdditionVal: 104 } },
            { uid: '4', suitId: 300030, name: '破势', baseAttrs: { attackAdditionRate: 0.55 } },
            { uid: '5', suitId: 300052, name: '荒骷髅', baseAttrs: { maxHpAdditionVal: 2052 } },
            { uid: '6', suitId: 300052, name: '荒骷髅', baseAttrs: { critPowerAdditionVal: 0.89 } },
          ],
        }}
      />,
    );
    expect(screen.getByText('4+boss2')).toBeTruthy();
  });
});
