/** @file 覆盖 PVE 输出矩阵工具栏与常规辅助式神卡片墙的全部筛选与参数联动。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PveAssistCards } from '../../src/features/soul-analysis/components/PveAssistCards';
import { PveMatrixToolbar } from '../../src/features/soul-analysis/components/PveMatrixToolbar';
import type {
  PveAssistCardResult,
  PveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-types';
import { blankPanel } from '../../src/features/soul-calculator/model/config';

describe('PVE 输出矩阵工具栏与常规辅助卡片墙', () => {
  it('PveMatrixToolbar 覆盖标杆式神切换、四个开关、参考线解析与快捷配速档位', () => {
    const baseOpts: PveMatrixOptions = {
      heroId: '361',
      fullCritOnly: true,
      superStar: false,
      minSpeed: null,
      validInnateOnly: false,
      includeExtendedColumns: false,
      maxLevelOnly: true,
      sixStarOnly: true,
      qualifiedLine: null,
      graduatedLine: null,
    };
    const onChange = vi.fn();
    const { rerender } = render(<PveMatrixToolbar options={baseOpts} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText(/只计算满暴/));
    fireEvent.click(screen.getByLabelText(/超星 ≥128 速/));
    fireEvent.click(screen.getByLabelText(/仅限有效固有首领/));
    fireEvent.click(screen.getByLabelText(/展开彼世首领与纯散件/));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fullCritOnly: false }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ superStar: true }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ validInnateOnly: true }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ includeExtendedColumns: true }),
    );

    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0], { target: { value: '29500' } });
    fireEvent.change(inputs[0], { target: { value: '' } });
    fireEvent.change(inputs[1], { target: { value: '-10' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ qualifiedLine: 29500 }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ qualifiedLine: null }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ graduatedLine: null }));

    const heroButtons = screen
      .getByRole('group', { name: '标杆输出式神' })
      .querySelectorAll('button');
    fireEvent.click(heroButtons[heroButtons.length - 1]);
    const lastCall = onChange.mock.calls.at(-1)?.[0] as PveMatrixOptions;
    rerender(
      <PveMatrixToolbar options={{ ...baseOpts, heroId: lastCall.heroId }} onChange={onChange} />,
    );
    const speedGroup = screen.queryByRole('group', { name: '快捷配速档位' });
    if (speedGroup) {
      const speedBtns = speedGroup.querySelectorAll('button');
      if (speedBtns.length > 1) fireEvent.click(speedBtns[1]);
      fireEvent.click(speedBtns[0]);
    }
  });

  it('PveAssistCards 覆盖空列表、分组筛选、未达标/差一点达标筛选与关键词检索', () => {
    const onInspect = vi.fn();
    const { rerender } = render(<PveAssistCards cards={[]} onInspect={onInspect} />);
    expect(screen.getByText(/暂无常规辅助计算结果/)).toBeTruthy();

    const cards: PveAssistCardResult[] = [
      {
        presetId: 'c1',
        heroId: '382',
        heroName: '因幡辉夜姬',
        rarity: 'SP',
        group: 'core',
        roleTag: '暴伤打火',
        basePanel: blankPanel,
        plans: [
          {
            planId: 'p1',
            label: '散件爆伤',
            recipe: { kind: 'scatter' },
            note: '测试',
            result: {
              metric: 'critDamage',
              panelMode: 'total',
              value: 3.1,
              qualifiedLine: 3.3,
              graduatedLine: 3.8,
              tier: 'below',
              truncated: false,
              visited: 10,
              elapsedMs: 1,
              missingInnateCount: 0,
              totalPanel: { ...blankPanel, critDamage: 3.1 },
              bonusPanel: { ...blankPanel, critDamage: 1.6 },
              pieces: [],
            },
          },
        ],
      },
      {
        presetId: 'c2',
        heroId: '355',
        heroName: '千姬',
        rarity: 'SSR',
        group: 'extended',
        roleTag: '增伤锤子',
        basePanel: blankPanel,
        plans: [
          {
            planId: 'p2',
            label: '涂佛攻击',
            recipe: { kind: 'scatter' },
            note: '测试',
            result: {
              metric: 'attack',
              panelMode: 'total',
              value: 9500,
              qualifiedLine: 8000,
              graduatedLine: 9000,
              tier: 'graduated',
              truncated: false,
              visited: 10,
              elapsedMs: 1,
              missingInnateCount: 0,
              totalPanel: { ...blankPanel, attack: 9500 },
              bonusPanel: { ...blankPanel, attack: 6000 },
              pieces: [],
            },
          },
        ],
      },
    ];

    rerender(<PveAssistCards cards={cards} onInspect={onInspect} />);
    expect(document.querySelectorAll('.z-rarity-emblem').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: '核心八位' }));
    expect(screen.getByText('因幡辉夜姬')).toBeTruthy();
    expect(screen.queryByText('千姬')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '生态补充十位' }));
    expect(screen.getByText('千姬')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /全部（2）/ }));
    fireEvent.click(screen.getByRole('button', { name: '未达标' }));
    fireEvent.click(screen.getByRole('button', { name: '差一点达标' }));
    expect(screen.getByText('因幡辉夜姬')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '全部状态' }));
    fireEvent.change(screen.getByPlaceholderText(/搜索辅助式神/), { target: { value: '增伤' } });
    expect(screen.getByText('千姬')).toBeTruthy();
  });
});
