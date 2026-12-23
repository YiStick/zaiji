/** @file 补齐 team-presets 模型：soul-combination、preset-equipment-display、preset-members、soul-plan-validation 与 preset-hunling 分支。 */
import { describe, expect, it } from 'vitest';
import {
  equipmentPatternParts,
  equipmentSetItems,
} from '../src/features/team-presets/model/preset-equipment-display';
import {
  presetHunlingImage,
  presetHunlingName,
} from '../src/features/team-presets/model/preset-hunling';
import {
  createPresetMemberResolver,
  currentSkillLevels,
  type PresetMember,
} from '../src/features/team-presets/model/preset-members';
import { summarizeSoulCombination } from '../src/features/team-presets/model/soul-combination';
import {
  parseSoulPlanGroups,
  parseSoulPlans,
} from '../src/features/team-presets/model/soul-plan-validation';
import type { AccountSnapshot, HunlingRecord, SoulRecord } from '../src/shared/types/account-types';
import type { CharacterRecord } from '../src/shared/types/character-types';
import type { TeamPreset } from '../src/shared/types/team-preset-types';

/** 构造御魂记录。@param uid 标识。@param suitId 套装号。@param name 名称。@returns 御魂记录。 */
function soul(uid: string, suitId: number, name?: string): SoulRecord {
  return { uid, suitId, name, equipId: 1 };
}

describe('b95 soul-combination 与 preset-equipment-display 分支', () => {
  it('覆盖超过6件异常、4+2散件、纯首领2+2、首领套加散件与未知套装回退', () => {
    const seven = Array.from({ length: 7 }, (_, i) => soul(`u${i}`, 300010, '破势'));
    expect(summarizeSoulCombination(seven)).toEqual({
      name: '御魂方案异常',
      pattern: '超过六个位置',
    });
    const fourPlusTwoBroken = [
      soul('a1', 300010),
      soul('a2', 300010),
      soul('a3', 300010),
      soul('a4', 300010),
      soul('b1', 300004),
      soul('c1', 300002),
    ];
    expect(summarizeSoulCombination(fourPlusTwoBroken)).toEqual({
      name: '招财猫 · 散件',
      pattern: '4+2散件',
    });
    const bossComplete = [
      soul('g1', 300050),
      soul('g2', 300050),
      soul('h1', 300052),
      soul('h2', 300052),
    ];
    expect(summarizeSoulCombination(bossComplete).pattern).toBe('首领2+2');
    const bossWithBroken = [soul('g1', 300050), soul('g2', 300050), soul('x1', 300010)];
    expect(summarizeSoulCombination(bossWithBroken)).toEqual({
      name: '土蜘蛛 · 散件',
      pattern: '首领套＋散件',
    });
    const unknown = [soul('z1', undefined as unknown as number, undefined)];
    expect(summarizeSoulCombination(unknown)).toEqual({
      name: '未知套装',
      pattern: '套装类型未核实',
    });
  });

  it('覆盖 equipmentSetItems 未知套装提前返回及 equipmentPatternParts 全分段分支', () => {
    const unverifiedMember: PresetMember = {
      key: 'k1',
      uid: 'h1',
      role: 'hero',
      hero: null,
      name: '测试',
      avatar: null,
      skills: '',
      action: '妖术',
      loadout: { source: 'preset', uids: ['z1'] },
      souls: [soul('z1', 999999, '未核实套')],
      missingSouls: 0,
      hunling: null,
    };
    expect(equipmentSetItems(unverifiedMember)).toEqual([]);
    expect(equipmentPatternParts('套装类型未核实')).toEqual(['类型', '未核实']);
    expect(equipmentPatternParts('超过六个位置')).toEqual(['位置', '异常']);
    expect(equipmentPatternParts('同套4+2')).toEqual(['同套', '4+2']);
    expect(equipmentPatternParts('4+2散件')).toEqual(['4+2', '散件']);

    // 覆盖 catalog 缺失回退 soul.name 统计件数分支。
    const byNameMember: PresetMember = {
      ...unverifiedMember,
      souls: [
        soul('s1', 999998, '破势'),
        soul('s2', 999998, '破势'),
        soul('s3', 999998, '破势'),
        soul('s4', 999998, '破势'),
      ],
    };
    expect(equipmentSetItems(byNameMember)[0]?.count).toBe(4);
  });
});

describe('b95 preset-members、soul-plan-validation 与 preset-hunling 分支', () => {
  it('覆盖 selectedSkillIds 匹配 id、非法等级显示横杠、uid 回退与空 loadout', () => {
    const hero: CharacterRecord = {
      uid: 'u-hero',
      heroId: 311,
      name: '鬼切',
      selectedSkillIds: [101, 102],
      skills: [
        { id: 101, level: 0 },
        { id: 102, level: 5 },
      ],
    };
    expect(currentSkillLevels(hero)).toBe('技能 —/5');

    const snapshot: AccountSnapshot = {
      heroes: [hero],
      souls: [],
    };
    const team: TeamPreset = {
      id: 't1',
      name: '测试队',
      onmyojiUid: null,
      heroUids: ['u-hero', null],
      loadouts: {},
    };
    const members = createPresetMemberResolver(snapshot)(team);
    expect(members[1].loadout).toBeNull();
    expect(members[2].loadout).toEqual({ source: 'none', uids: [] });
  });

  it('覆盖御魂方案校验非法元素、重复索引、重复分组与跨引用缺失，以及契灵名称与图片回退', () => {
    expect(parseSoulPlans([null])).toBeNull();
    expect(
      parseSoulPlans([
        { index: 1, name: 'A', uids: [], bindings: null },
        { index: 1, name: 'B', uids: [], bindings: null },
      ]),
    ).toBeNull();
    const indices = new Set([1]);
    expect(
      parseSoulPlanGroups(
        [
          { id: 'g1', name: '组1', planIndices: [1] },
          { id: 'g1', name: '组2', planIndices: [1] },
        ],
        indices,
      ),
    ).toBeNull();
    expect(parseSoulPlanGroups([{ id: 'g1', name: '组1', planIndices: [99] }], indices)).toBeNull();

    const unknownHunling: HunlingRecord = { uid: 'h1', id: 999, name: '' };
    expect(presetHunlingName(unknownHunling)).toBe('未知契灵');
    expect(presetHunlingImage(unknownHunling)).toBeNull();
    const shinyHunling: HunlingRecord = { uid: 'h2', id: 100, name: '', shiny: true };
    expect(presetHunlingName(shinyHunling)).toBeTruthy();
    expect(presetHunlingImage(shinyHunling)).toBe('/assets/hunlings/100-shiny-transparent.png');
  });
});
