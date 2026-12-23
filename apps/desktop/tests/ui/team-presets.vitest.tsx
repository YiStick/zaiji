/** @file 验证游戏分组与名称筛选、实例技能和御魂浮层的鼠标及键盘操作。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { TeamPresetBrowser } from '../../src/features/team-presets/components/TeamPresetBrowser';
import { presetFixture, presetSnapshot } from '../team-presets-fixture';
import { PresetEquipment } from '../../src/features/team-presets/components/PresetEquipment';
import { createPresetMemberResolver } from '../../src/features/team-presets/model/preset-members';
import soulCatalog from '../../src/shared/catalog/data/soul-catalog.json';
import { PresetEquipmentPiece } from '../../src/features/team-presets/components/PresetEquipmentPiece';
import { selectChoiceOption, waitForTooltipClosed } from './ui-test-helpers';

it('按游戏分组与原队伍名称筛选，清空后保持游戏原顺序', () => {
  render(<TeamPresetBrowser presets={presetFixture} snapshot={presetSnapshot} />);
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual(['【魂土】12s', '【魂十】9s', '日常队伍']);
  selectChoiceOption('游戏内分组', '御魂|真蛇');
  fireEvent.change(screen.getByLabelText('队伍名称'), { target: { value: '9S' } });
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('【魂十】9s');
  expect(screen.getByText('技能 5/1/2')).toBeTruthy();
  expect(screen.getByText('技能 4/5/5')).toBeTruthy();
  expect(screen.getByText('锁二技能')).toBeTruthy();
  expect(screen.getAllByText('无御魂')).toHaveLength(1);
  expect(screen.getByText('无需契灵')).toBeTruthy();
  expect(screen.queryByText('当前装备')).toBeNull();
  expect(screen.queryByText('阴阳师 / 英杰')).toBeNull();
  selectChoiceOption('游戏内分组', '临时|活动');
  expect(screen.getByText('没有匹配的队伍')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3);
});

it('仅预设御魂可打开详情，鼠标和键盘可查看六个位置，Escape关闭', async () => {
  render(<TeamPresetBrowser presets={presetFixture} snapshot={presetSnapshot} />);
  /** 只有预设绑定的同名式神具有详情按钮，旧快照的当前装备不得显示。 */
  expect(screen.getAllByRole('button', { name: '查看同名式神的御魂详情' })).toHaveLength(1);
  const trigger = screen.getAllByRole('button', { name: '查看同名式神的御魂详情' })[0];
  fireEvent.mouseEnter(trigger);
  expect(within(screen.getByRole('tooltip')).getByText('预设御魂')).toBeTruthy();
  expect(within(screen.getByRole('tooltip')).getAllByRole('region')).toHaveLength(6);
  /** 图标、号位外框和强化角标均属于同一件真实御魂。 */
  const firstPiece = within(screen.getByRole('region', { name: '1号位' }));
  expect(firstPiece.getByRole('heading', { name: '破势' })).toBeTruthy();
  expect(firstPiece.getByAltText('破势头像').getAttribute('src')).toMatch(
    /\/assets\/souls\/\d+\.png$/,
  );
  expect(firstPiece.getByLabelText('强化等级 +15').textContent).toBe('+15');
  expect(
    within(screen.getByRole('tooltip')).getByText('有 1 件方案御魂未在本次库存中找到。'),
  ).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitForTooltipClosed();
  fireEvent.focus(trigger);
  expect(screen.getByRole('tooltip')).toBeTruthy();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.getByRole('tooltip').contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitForTooltipClosed();
  expect(document.activeElement).toBe(trigger);
  fireEvent.mouseEnter(trigger);
  fireEvent.blur(trigger);
  await waitForTooltipClosed();
});

it('详情的强化角标区分真实零级与未读取，不把缺失状态显示成满级', () => {
  /** soul 是匿名夹具里的真实字段结构，不补全未知强化等级。 */
  const soul = presetSnapshot.souls![0];
  const { rerender } = render(
    <PresetEquipmentPiece position={1} soul={{ ...soul, strongLevel: 0 }} />,
  );
  expect(screen.getByLabelText('强化等级 +0').textContent).toBe('+0');
  rerender(<PresetEquipmentPiece position={1} soul={{ ...soul, strongLevel: null }} />);
  expect(screen.getByLabelText('强化等级未读取').textContent).toBe('—');
  rerender(<PresetEquipmentPiece position={1} soul={undefined} />);
  expect(screen.queryByLabelText('强化等级未读取')).toBeNull();
  expect(screen.getByRole('heading', { name: '无可用御魂记录' })).toBeTruthy();
});

it('图标按实际件数表达4+2、仅四件套和三首领，完整名称与号位仍可读取', () => {
  /** cases 覆盖图标容易误报六件同套或丢失三首领名称的实际搭配。 */
  const cases = [
    { names: ['破势', '破势', '破势', '破势', '荒骷髅', '荒骷髅'], counts: ['4', '2'] },
    { names: ['火灵', '火灵', '火灵', '火灵'], counts: ['4'] },
    {
      names: ['土蜘蛛', '土蜘蛛', '荒骷髅', '荒骷髅', '鬼灵歌伎', '鬼灵歌伎'],
      counts: ['2', '2', '2'],
    },
  ];
  /** suitIds、baseMember 分别为公开套装目录与匿名成员，不使用真实账号。 */
  const suitIds = new Map(Object.entries(soulCatalog).map(([id, name]) => [name, id]));
  const baseMember = createPresetMemberResolver(presetSnapshot)(presetFixture.teams[0])[1];
  for (const example of cases) {
    /** souls 用实际套装编号构造匿名装备，缺失的六号位不能补造成暴击。 */
    const souls = example.names.map((name, index) => ({
      uid: `icon-test-${index}`,
      name,
      suitId: suitIds.get(name),
      equipId: (index + 11) * 10000 + 6,
      baseAttrs: { attackAdditionRate: 0.55 },
    }));
    /** member 只替换预设内装备，保留现有具体成员身份。 */
    const member = {
      ...baseMember,
      souls,
      missingSouls: 0,
      loadout: { source: 'preset' as const, uids: souls.map((soul) => soul.uid) },
    };
    const { container, unmount } = render(<PresetEquipment member={member} />);
    const trigger = screen.getByRole('button', { name: '查看同名式神的御魂详情' });
    const description = document.getElementById(trigger.getAttribute('aria-describedby') ?? '');
    expect(
      [...container.querySelectorAll('.preset-equipment-count')].map((badge) => badge.textContent),
    ).toEqual(example.counts);
    for (const name of new Set(example.names)) expect(description?.textContent).toContain(name);
    expect(description?.textContent).toContain('2号位：攻');
    expect(description?.textContent).toContain(
      example.names.length === 4 ? '6号位：—' : '6号位：攻',
    );
    fireEvent.mouseEnter(trigger);
    for (const name of new Set(example.names))
      expect(screen.getByRole('tooltip').textContent).toContain(name);
    unmount();
  }
});
