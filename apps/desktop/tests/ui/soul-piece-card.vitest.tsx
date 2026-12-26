/** @file 验证公共卡片的真实星级、首领固定属性、未知边界，以及整理与预设的共同展示。 */
import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SoulPieceCard } from '../../src/features/souls/display';
import { DiscardSoulCard } from '../../src/features/soul-discard/components/DiscardSoulCard';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../../src/features/soul-discard/model/rule-preset-engine';
import { PresetEquipmentPiece } from '../../src/features/team-presets/components/PresetEquipmentPiece';
import { soulCardSnapshot } from '../soul-card-fixture';

it.each([
  [1, '暴击', '+8%'],
  [2, '防御加成', '+16%'],
  [4, '攻击加成', '+8%'],
  [5, '生命加成', '+8%'],
  [6, '效果命中', '+8%'],
  [7, '效果抵抗', '+8%'],
] as const)('样本 %i 的固定属性为 %s %s，不混入副属性或伪造强化次数', (index, name, value) => {
  const soul = soulCardSnapshot().souls![index];
  const original = structuredClone(soul);
  render(<SoulPieceCard soul={soul} digits={2} />);
  const fixed = screen.getByRole('group', { name: '固定属性' });
  expect(within(fixed).getByText(name)).toBeTruthy();
  expect(within(fixed).getByText(value)).toBeTruthy();
  expect(within(fixed).queryByLabelText(/强化/)).toBeNull();
  expect(within(screen.getByRole('group', { name: '副属性' })).queryByText(value)).toBeNull();
  expect(soul).toEqual(original);
});

it('星级由装备编号识别，与强化等级独立，特殊编号不补猜六星', () => {
  const souls = soulCardSnapshot().souls!;
  const view = render(<SoulPieceCard soul={souls[3]} />);
  expect(screen.getByLabelText('星级 5 星')).toBeTruthy();
  expect(screen.getByLabelText('强化等级 +15')).toBeTruthy();
  view.rerender(<SoulPieceCard soul={souls[9]} />);
  expect(screen.getByLabelText('星级 6 星')).toBeTruthy();
  expect(screen.getByLabelText('强化等级 +0')).toBeTruthy();
  view.rerender(<SoulPieceCard soul={souls[11]} />);
  expect(screen.getByLabelText('星级未读取')).toBeTruthy();
  expect(screen.queryByLabelText('星级 6 星')).toBeNull();
});

it('普通御魂没有固定属性，首领缺失或非法编号明确未读取，不伪造零或八个百分点', () => {
  const souls = soulCardSnapshot().souls!;
  const view = render(<SoulPieceCard soul={souls[0]} />);
  expect(screen.queryByRole('group', { name: '固定属性' })).toBeNull();
  for (const singleAttr of [null, 99]) {
    view.rerender(<SoulPieceCard soul={{ ...souls[1], singleAttr }} />);
    const fixed = screen.getByRole('group', { name: '固定属性' });
    expect(within(fixed).getByText('未读取')).toBeTruthy();
    expect(within(fixed).queryByText('+8%')).toBeNull();
    expect(within(fixed).queryByText('+0%')).toBeNull();
  }
});

it('整理卡片与预设均展示同一件首领的固定属性与图标', () => {
  const row = analyzeWithRulePreset(
    soulCardSnapshot(),
    defaultRulePresetsStore().presets[0],
  ).rows.find((item) => item.soul.singleAttr === 4)!;
  const { container } = render(
    <>
      <DiscardSoulCard
        row={row}
        selected={false}
        kept={false}
        onSelect={vi.fn()}
        onKeep={vi.fn()}
      />
      <PresetEquipmentPiece soul={row.soul} position={2} />
    </>,
  );
  const cardHead = container.querySelector<HTMLElement>('header.discard-card-head')!;
  const innatePill = within(cardHead).getByLabelText('首领固有属性');
  expect(within(innatePill).getByText('固有')).toBeTruthy();
  expect(within(innatePill).getByText('暴击')).toBeTruthy();
  expect(within(innatePill).getByText('+8%')).toBeTruthy();
  expect(screen.getAllByAltText('土蜘蛛头像')).toHaveLength(2);
});
