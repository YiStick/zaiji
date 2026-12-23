/**
 * @file 汇总全部式神的技能养成配置，并为未来新增目录式神提供安全兜底建议。
 */
import type {
  BlackEggPriority,
  ShikigamiRarity,
  ShikigamiSkillRecommendation,
} from '../model/recommendation-types';
import { toSkillRecommendation } from './skill-profile-types';
import type { AuthoredSkillProfile } from './skill-profile-types';
import { CORE_SKILL_PROFILES } from './skill-profiles-core';
import { HIGH_SKILL_PROFILES } from './skill-profiles-high';
import { NICHE_SKILL_PROFILES } from './skill-profiles-niche';
import { SITUATIONAL_SKILL_PROFILES } from './skill-profiles-situational';

/** 合并全部已核验式神的技能养成配置索引（覆盖现有阵容目录全部 79 位已入库图鉴式神）。 */
export const ALL_SKILL_PROFILES: Readonly<Record<string, AuthoredSkillProfile>> = {
  ...CORE_SKILL_PROFILES,
  ...HIGH_SKILL_PROFILES,
  ...SITUATIONAL_SKILL_PROFILES,
  ...NICHE_SKILL_PROFILES,
  /** 久次良：SR 卡免黑蛋，二技能被动上限 1 级，三技能 Lv4 拉条增至 30%、Lv5 暴伤增至 30%（道馆共潜工具人）。 */
  '332': {
    min: '114',
    target: '115',
    star: 6,
    blackEgg: 'none',
    tags: ['道馆拉条', '免黑蛋'],
    summary:
      'SR 卡免黑蛋，二技能被动固定 1 级，三技能 4 级解锁 30% 群体拉条、5 级补足 30% 暴伤加成，适合道馆进攻拉条位。',
  },
  /** 笼梦祸津神（SP 祸津神）：新实装道馆核心（待同步本地图鉴编号），攻略实测至少 153 起用。 */
  'name:笼梦祸津神': {
    min: '153',
    target: '155',
    star: 6,
    blackEgg: 'high',
    rarity: 'SP',
    tags: ['道馆核心', '治疗保命'],
    summary:
      'SP 祸版本道馆进攻核心（7 套流沙河底道馆阵容出场 6 套），至少 153 即可上场，推荐 155。',
  },
};

/** 面向领域模型返回的规范化技能与定位资料。 */
export interface ResolvedShikigamiProfile {
  /** 生效稀有度（图鉴缺失时回退到人工显式声明）。 */
  readonly rarity: ShikigamiRarity;
  /** 黑蛋投入优先度。 */
  readonly blackEggPriority: BlackEggPriority;
  /** 定位标签数组。 */
  readonly roleTags: readonly string[];
  /** 完整技能养成门槛与说明。 */
  readonly skillRecommendation: ShikigamiSkillRecommendation;
}

/**
 * 为尚未单独配置的新增目录式神生成保守的通用兜底配置。
 * @param rarity 式神稀有度。
 * @returns 不虚构具体卡技能机制的保守通用建议。
 */
function buildFallbackProfile(rarity: ShikigamiRarity): AuthoredSkillProfile {
  /** isFreeSkill 表示 R/SR/N 等无需消耗黑蛋即可喂满技能的稀有度。 */
  const isFreeSkill = rarity === 'SR' || rarity === 'R' || rarity === 'N';
  return {
    min: isFreeSkill ? '111' : '155',
    target: '155',
    star: isFreeSkill ? 5 : 6,
    blackEgg: isFreeSkill ? 'none' : 'low',
    tags: isFreeSkill ? ['功能补位', '免黑蛋'] : ['阵容补位'],
    summary: isFreeSkill
      ? '免黑蛋式神，可结合实际出场阵容逐步使用同名卡喂满关键技能。'
      : '建议先确认对应推荐阵容中的核心机制，再按需将关键技能升至满级。',
  };
}

/**
 * 根据式神编号与稀有度解析技能养成配置与定位标签。
 * @param heroId 图鉴式神类型编号。
 * @param rarity 式神稀有度。
 * @returns 技能建议、黑蛋优先级与定位标签。
 */
export function resolveShikigamiSkillProfile(
  heroId: string,
  rarity: ShikigamiRarity,
): ResolvedShikigamiProfile {
  /** authored 为人工核验配置，缺失时回退至安全通用建议。 */
  const authored = Object.hasOwn(ALL_SKILL_PROFILES, heroId)
    ? ALL_SKILL_PROFILES[heroId]
    : buildFallbackProfile(rarity);
  const effectiveRarity = rarity === '未知' && authored.rarity ? authored.rarity : rarity;
  return {
    rarity: effectiveRarity,
    blackEggPriority: authored.blackEgg,
    roleTags: authored.tags,
    skillRecommendation: toSkillRecommendation(authored, effectiveRarity),
  };
}
