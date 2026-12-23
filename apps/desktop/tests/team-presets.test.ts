/** @file 验证预设边界与具体实例关联，旧快照和缺失装备不伪装成真实空数据。 */
import { expect, it } from 'vitest';
import { equipmentSummary } from '../src/features/team-presets/model/preset-equipment';
import {
  currentSkillLevels,
  createPresetMemberResolver,
} from '../src/features/team-presets/model/preset-members';
import { parseTeamPresets } from '../src/features/team-presets/model/preset-validation';
import { presetFixture, presetSnapshot } from './team-presets-fixture';
import { presetActionLabel } from '../src/features/team-presets/model/preset-actions';

it('区分旧快照、真实空预设和损坏引用', () => {
  expect(parseTeamPresets(undefined).status).toBe('missing');
  expect(parseTeamPresets({ groups: [], teams: [], equipmentError: null }).status).toBe('ready');
  expect(parseTeamPresets({ ...presetFixture, teams: [] }).status).toBe('invalid');
  expect(
    parseTeamPresets({
      ...presetFixture,
      groups: [presetFixture.groups[0], presetFixture.groups[0]],
    }).status,
  ).toBe('invalid');
  expect(parseTeamPresets({ ...presetFixture, equipmentError: 1 }).status).toBe('invalid');
});

it('同名式神按实例读取等级与预设行动，只展示预设装备', () => {
  /** members 包含阴阳师与两只同类型式神，数据不按类型编号汇总。 */
  const members = createPresetMemberResolver(presetSnapshot)(presetFixture.teams[0]);
  expect(members.map((member) => member.uid)).toEqual(['role', 'hero-a', 'hero-b']);
  expect(members[1].skills).toBe('技能 5/1/2');
  expect(members[2].skills).toBe('技能 4/5/5');
  expect(members[1].souls.map((soul) => soul.uid)).toEqual(['bound-1', 'bound-2']);
  expect(members[1].action).toBe('锁二技能');
  expect(members[2].action).toBe('妖术');
  expect(members[0].action).toBe('妖术');
  expect(equipmentSummary(members[1])).toBe('御魂记录不完整');
  expect(equipmentSummary(members[2])).toBe('无御魂');
  expect(members[2].souls).toEqual([]);
  expect(currentSkillLevels(null)).toBe('技能等级未读取');
});

it('没有库存或实例时保留缺失，明确空绑定不会显示当前装备', () => {
  /** members 模拟旧快照缺少库存与成员，避免错误套用相同式神的其他实例。 */
  const members = createPresetMemberResolver({ heroes: [] })(presetFixture.teams[0]);
  expect(members[1].hero).toBeNull();
  expect(members[1].missingSouls).toBe(3);
  expect(members[1].skills).toBe('技能等级未读取');
  expect(equipmentSummary({ ...members[1], loadout: { source: 'preset', uids: [] } })).toBe(
    '无御魂',
  );
  expect(equipmentSummary({ ...members[1], loadout: { source: 'unknown', uids: null } })).toBe(
    '御魂未读取',
  );
});

it('未配置默认妖术，主技能与特殊技能不混用为技能等级', () => {
  expect(presetActionLabel(undefined)).toBe('妖术');
  expect(presetActionLabel(null)).toBe('妖术');
  expect(presetActionLabel(0)).toBe('妖术');
  expect(presetActionLabel(11)).toBe('妖术');
  expect(presetActionLabel(1)).toBe('锁一技能');
  expect(presetActionLabel(3)).toBe('锁三技能');
  expect(presetActionLabel(33831)).toBe('锁定特殊技能');
  expect(presetActionLabel(-1)).toBe('技能策略未读取');
  expect(
    parseTeamPresets({
      ...presetFixture,
      teams: [{ ...presetFixture.teams[0], heroAiSkills: ['2'] }],
    }).status,
  ).toBe('invalid');
});

it('同一快照的关联器复用多队库存，切换快照后不混用同编号实例', () => {
  /** resolve、team 分别是当前快照关联器和另一支使用相同成员的队伍。 */
  const resolve = createPresetMemberResolver(presetSnapshot);
  const team = { ...presetFixture.teams[0], id: 'another-team' };
  expect(resolve(team)[1].souls).toEqual(resolve(presetFixture.teams[0])[1].souls);
  expect(resolve(team)[1].key).not.toBe(resolve(presetFixture.teams[0])[1].key);
  /** newer 保留同编号但更新属性，独立关联器必须使用新快照的实例。 */
  const newer = {
    ...presetSnapshot,
    souls: presetSnapshot.souls!.map((soul) => ({ ...soul, strongLevel: 0 })),
  };
  expect(createPresetMemberResolver(newer)(team)[1].souls[0].strongLevel).toBe(0);
  expect(resolve(team)[1].souls[0].strongLevel).toBe(15);
});
