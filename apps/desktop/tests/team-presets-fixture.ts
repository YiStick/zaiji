/** @file 匿名夹具覆盖同类型多只实例、预设行动、当前技能等级及应忽略的旧当前装备。 */
import type { AccountSnapshot } from '../src/shared/types/account-types';
import type { TeamPresetData } from '../src/shared/types/team-preset-types';

/** 游戏原名及原分组顺序，不使用真实账号编号。 */
export const presetFixture: TeamPresetData = {
  groups: [
    { id: 'empty', name: '临时|活动', teamIds: [] },
    { id: 'souls', name: '御魂|真蛇', teamIds: ['team-b', 'team-a'] },
    { id: 'daily', name: '日常|地鬼', teamIds: ['team-c'] },
  ],
  teams: [
    {
      id: 'team-a',
      name: '【魂十】9s',
      onmyojiUid: 'role',
      hunlingUid: null,
      heroUids: ['hero-a', 'hero-b'],
      onmyojiAiSkill: 0,
      heroAiSkills: [2, 11],
      loadouts: {
        role: { source: 'current', uids: [] },
        'hero-a': { source: 'preset', uids: ['bound-1', 'bound-2', 'missing'] },
        'hero-b': { source: 'current', uids: ['current-1'] },
      },
    },
    { id: 'team-b', name: '【魂土】12s', onmyojiUid: null, heroUids: [], loadouts: {} },
    { id: 'team-c', name: '日常队伍', onmyojiUid: null, heroUids: [], loadouts: {} },
  ],
  equipmentError: null,
};

/** 同名实例技能不同，保证页面不能按 heroId 错合并。 */
export const presetSnapshot: AccountSnapshot = {
  name: '测试角色',
  server_id: 1,
  short_id: 1,
  team_presets: presetFixture,
  heroes: [
    { heroId: 10, name: '晴明', heroUid: 'role', skills: [] },
    {
      heroId: 999999,
      name: '同名式神',
      heroUid: 'hero-a',
      selectedSkillIds: [3, 1, 2],
      skills: [
        { skill_id: 1, level: 1 },
        { skill_id: 2, level: 2 },
        { skill_id: 3, level: 5 },
      ],
    },
    {
      heroId: 999999,
      name: '同名式神',
      heroUid: 'hero-b',
      skills: [
        { skill_id: 1, level: 4 },
        { skill_id: 2, level: 5 },
        { skill_id: 3, level: 5 },
      ],
    },
  ],
  souls: [
    {
      uid: 'bound-1',
      name: '破势',
      suitId: 1,
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { speedAdditionVal: 12 },
    },
    {
      uid: 'bound-2',
      name: '破势',
      suitId: 1,
      equipId: 120006,
      strongLevel: 15,
      baseAttrs: { attackAdditionRate: 0.55 },
    },
    {
      uid: 'current-1',
      name: '火灵',
      suitId: 2,
      equipId: 160006,
      strongLevel: 15,
      baseAttrs: { critRateAdditionVal: 0.55 },
    },
  ],
};
