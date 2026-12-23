/** @file 验证队伍契灵按实例绑定，区分无需、旧快照缺失、库存未读取和实例丢失。 */
import { expect, it } from 'vitest';
import { createPresetMemberResolver } from '../src/features/team-presets/model/preset-members';
import { parseTeamPresets } from '../src/features/team-presets/model/preset-validation';
import { presetFixture, presetSnapshot } from './team-presets-fixture';

/** 契灵的类型相同但实例和等级不同，不能按类型替换。 */
const hunlings = [
  { uid: 'current-spirit', id: 103, lv: 20, star: 6, name: '小黑' },
  { uid: 'bound-spirit', id: 103, lv: 0, star: 4, name: '小黑' },
];

it('阴阳师关联预设契灵实例，丢弃旧快照里的阴阳师御魂', () => {
  /** team 故意包含旧角色御魂，不能显示到契灵位置。 */
  const team = {
    ...presetFixture.teams[0],
    hunlingUid: 'bound-spirit',
    loadouts: {
      ...presetFixture.teams[0].loadouts,
      role: { source: 'preset' as const, uids: ['bound-1'] },
    },
  };
  const members = createPresetMemberResolver({ ...presetSnapshot, hunlings })(team);
  expect(members[0].hunling).toEqual({ status: 'ready', record: hunlings[1] });
  expect(members[0].loadout).toBeNull();
  expect(members[0].souls).toEqual([]);
  expect(members[1].hunling).toBeNull();
  expect(members[1].souls).toHaveLength(2);
});

it('没有契灵与契灵未读取、绑定丢失分别保留状态，不回退同类型库存', () => {
  /** resolve、team 分别为真实库存关联器与当前队伍。 */
  const resolve = createPresetMemberResolver({ ...presetSnapshot, hunlings });
  const team = presetFixture.teams[0];
  expect(resolve({ ...team, hunlingUid: null })[0].hunling).toEqual({ status: 'none' });
  expect(resolve({ ...team, hunlingUid: undefined })[0].hunling).toEqual({ status: 'unread' });
  expect(resolve({ ...team, hunlingUid: 'deleted-spirit' })[0].hunling).toEqual({
    status: 'missing',
  });
  expect(
    createPresetMemberResolver(presetSnapshot)({ ...team, hunlingUid: 'bound-spirit' })[0].hunling,
  ).toEqual({ status: 'unread' });
});

it('契灵绑定编号受运行时校验，旧快照缺失字段仍能查看原队伍', () => {
  /** withUid 只改变外部绑定字段，非法编号不能进入关联模型。 */
  const withUid = (value: unknown) => ({
    ...presetFixture,
    teams: [{ ...presetFixture.teams[0], hunlingUid: value }, ...presetFixture.teams.slice(1)],
  });
  expect(parseTeamPresets(withUid('bound-spirit')).status).toBe('ready');
  expect(parseTeamPresets(withUid(undefined)).status).toBe('ready');
  for (const value of ['', 103, false, {}])
    expect(parseTeamPresets(withUid(value)).status).toBe('invalid');
});
