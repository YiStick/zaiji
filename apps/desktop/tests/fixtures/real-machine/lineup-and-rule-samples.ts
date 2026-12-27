/** @file 实机金样本库（阵容 `#TA#`、6★ 难度多姿态预设与御魂弃置 v1/平安志规则）：严格对齐真实编解码器与 Schema。 */
import type { MsgPackValue } from '../../../src/features/lineup-configurations/model/ta-msgpack';

/**
 * `#TA#` 套装槽位实机边界样本：
 * - `fourPlusBrokenTuple`: `4 件套 + 散件`（主套子数组 `[[19]]` + 副套 `null`）；
 * - `v5SingleFourSetWithZeroPlaceholders`: v5 三元素套装位携带 `0` / `[0]` 空位占位符，不得误展开为 `"0"` 套装。
 */
export const REAL_MACHINE_TA_SOUL_SLOT_SAMPLES = {
  fourPlusBrokenTuple: [[19], null] as const,
  v5SingleFourSetWithZeroPlaceholders: [[19], 0, 0] as const,
  v5SingleFourSetWithZeroSubArrays: [[19], [0], [0]] as const,
  v5PureBrokenAllZeros: [0, 0, 0] as const,
  fourPlusBrokenRawConfig: [1, null, 0, [], [[19], null], null, []] as MsgPackValue,
  v5ZeroSubArraysRawConfig: [1, null, 0, [], [[19], [0], [0]], null, []] as MsgPackValue,
} as const;

/**
 * 6★ 难度（`difficulty: 6`）与多姿态超 8 技能预设式神（`SkillRecord` 对象数组）交接样本。
 */
export const REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE = {
  difficulty: 6,
  presetHeroWithTenSkills: {
    uid: 'hero-ssr-kinnara',
    heroUid: 'hero-ssr-kinnara',
    heroId: 349,
    name: '紧那罗',
    level: 40,
    star: 6,
    awake: 1,
    selectedSkillIds: [3491, 3492, 3493],
    skills: [
      { skill_id: 3491, level: 5 },
      { skill_id: 3492, level: 5 },
      { skill_id: 3493, level: 5 },
      { skill_id: 3494, level: 1 },
      { skill_id: 3495, level: 1 },
      { skill_id: 3496, level: 1 },
      { skill_id: 3497, level: 1 },
      { skill_id: 3498, level: 1 },
      { skill_id: 3499, level: 1 },
      { skill_id: 3500, level: 1 },
    ],
  },
} as const;

/**
 * 旧版 v1 御魂弃置规则组样本（直接兼容 `validateRuleGroup`）：
 * 包含 `"2:attackAdditionRate"` / `"4:攻击加成"` 字符串 `slotMainPairs` 与中文属性名（`'暴击'`、`'速度'`）。
 */
export const REAL_MACHINE_LEGACY_V1_SOUL_RULE_GROUP = {
  id: 'legacy-v1-burst',
  name: '旧版输出双暴胚',
  enabled: true,
  description: '历史 v1 导出字符串号位对与中文属性键样本',
  setNames: ['破势', '针女'],
  slotMainPairs: ['2:speedAdditionVal', '4:攻击加成', '6:暴击伤害'],
  innateStats: [],
  coreSubstats: ['暴击', '暴击伤害', '攻击加成'],
  generalSubstats: ['速度', 'speedAdditionVal'],
  requiredAllSubstats: [],
  forbiddenSubstats: [],
  minEffectiveScore: 5,
  minEffectiveUpgrades: 3,
  extremeSingleAttr: false,
} as const;

/**
 * 第三方平安志 `yys-rule-preset` 外部规则导入样本（直接兼容 `convertPingAnZhiPreset`）：
 * 同时包含合法已知套装规则与全部 `setIds` 均为未知新御魂名的规则条目，用于验证未知套装跳过告警防退化为全 78 套通配。
 */
export const REAL_MACHINE_PINGANZHI_IMPORT_SAMPLE = {
  format: 'yys-rule-preset',
  id: 'pinganzhi-real-sample',
  title: '平安志实机抽样规则',
  rules: [
    {
      id: 'paz-kyoukotsu',
      name: '已知狂骨输出',
      selector: {
        setIds: ['狂骨'],
        slots: [6],
        slotMainPairs: [{ slot: 6, mainAttribute: 'crit_rate' }],
      },
      scoring: {
        coreAttributes: ['crit_rate', 'crit_damage'],
        generalAttributes: ['attack_rate', 'speed'],
      },
    },
    {
      id: 'paz-unknown-suit',
      name: '未收录测试服新御魂',
      selector: {
        setIds: ['测试服未知新御魂甲', '测试服未知新御魂乙'],
        slots: [2, 4, 6],
        slotMainPairs: [{ slot: 2, mainAttribute: 'speed' }],
      },
      scoring: {
        coreAttributes: ['speed', 'effect_hit'],
        generalAttributes: [],
      },
    },
  ],
} as const;
