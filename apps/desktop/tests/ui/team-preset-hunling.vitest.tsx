/** @file 验证阴阳师展示预设契灵及无需状态，不显示式神御魂、当前契灵或式神星级。 */
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { TeamPresetCard } from '../../src/features/team-presets/components/TeamPresetCard';
import { createPresetMemberResolver } from '../../src/features/team-presets/model/preset-members';
import type { HunlingRecord } from '../../src/shared/types/account-types';
import { presetFixture, presetSnapshot } from '../team-presets-fixture';

/** 展示真实成员卡。@param uid 预设绑定，undefined 表示旧快照。@param hunlings 同次契灵库存。@returns 已解析的队伍卡片。 */
function presetCard(uid: string | null | undefined, hunlings?: HunlingRecord[] | null) {
  /** team、snapshot 保留同一角色的匿名预设与实例资料。 */
  const team = { ...presetFixture.teams[0], hunlingUid: uid };
  const snapshot = {
    ...presetSnapshot,
    hunlings,
    heroes: presetSnapshot.heroes!.map((hero) => ({ ...hero, level: 60, star: 2 })),
  };
  return (
    <TeamPresetCard
      team={team}
      groupName="日常"
      members={createPresetMemberResolver(snapshot)(team)}
    />
  );
}

it('阴阳师显示预设实例的图标与真实等级，式神仍展示御魂', () => {
  render(
    presetCard('bound-spirit', [
      { uid: 'current-spirit', id: 103, name: '小黑', lv: 20, star: 6, shiny: true },
      { uid: 'bound-spirit', id: 103, name: '小黑', lv: 0, star: 4, shiny: false },
    ]),
  );
  /** role 是实际阴阳师成员栏，不能混入式神配装或当前契灵。 */
  const role = within(screen.getByRole('article', { name: '晴明' }));
  expect(role.getByRole('group', { name: '预设契灵：小黑' })).toBeTruthy();
  expect(role.getByAltText('小黑契灵').getAttribute('src')).toContain(
    '/assets/hunlings/103-game.png',
  );
  expect(role.getByText('0级 · 4星')).toBeTruthy();
  expect(role.queryByText('无御魂')).toBeNull();
  expect(role.queryByText('20级 · 6星')).toBeNull();
  expect(role.getByText('等级 60')).toBeTruthy();
  expect(role.queryByText('等级 60 · 2 星')).toBeNull();
  expect(screen.getAllByRole('button', { name: '查看同名式神的御魂详情' })).toHaveLength(1);
});

it('明确无契灵显示无需契灵，读取缺失和绑定丢失使用不同提示', () => {
  const { rerender } = render(presetCard(null, []));
  expect(screen.getByLabelText('预设契灵：无需契灵')).toBeTruthy();
  rerender(presetCard(undefined, []));
  expect(screen.getByLabelText('预设契灵：契灵未读取')).toBeTruthy();
  rerender(presetCard('bound-spirit', null));
  expect(screen.getByLabelText('预设契灵：契灵未读取')).toBeTruthy();
  rerender(presetCard('deleted-spirit', []));
  expect(screen.getByLabelText('预设契灵：契灵记录缺失')).toBeTruthy();
  expect(screen.queryByText('无需契灵')).toBeNull();
});
