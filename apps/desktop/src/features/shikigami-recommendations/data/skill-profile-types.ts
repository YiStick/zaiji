/**
 * @file 式神技能养成配置的数据结构定义与技能模板解析辅助函数。
 */
import type {
  BlackEggPriority,
  ShikigamiRarity,
  ShikigamiSkillRecommendation,
} from '../model/recommendation-types';

/** 单只式神的人工核验技能养成配置。 */
export interface AuthoredSkillProfile {
  /** 最低可用技能模板，如 111、115、145、155。 */
  readonly min: string;
  /** 推荐满配技能模板，严格贴合该式神实际技能上限。 */
  readonly target: string;
  /** 推荐培养星级（4 至 6 星）。 */
  readonly star: number;
  /** 黑蛋投入优先度。 */
  readonly blackEgg: BlackEggPriority;
  /** 式神定位标签列表。 */
  readonly tags: readonly string[];
  /** 一句话实战养成说明。 */
  readonly summary: string;
  /** 二号机或卡技能留低级提示；无特殊需求时省略。 */
  readonly multiCopyNote?: string;
  /** 本地离线图鉴尚未同步最新式神时的显式稀有度补充（仅在图鉴未知时生效）。 */
  readonly rarity?: ShikigamiRarity;
}

/** 需要消耗御行达摩（黑蛋）升级技能的稀有度集合。 */
const BLACK_EGG_RARITIES = new Set<ShikigamiRarity>(['UR', 'SP', 'SSR']);

/**
 * 将技能模板字符串（如 155、X45）解析为逐槽位等级要求数组。
 * @param pattern 技能模板字符串，数字表示最低要求等级，X 表示不限。
 * @returns 逐槽位等级要求，X 对应 null。
 */
export function parseSkillPattern(pattern: string): readonly (number | null)[] {
  return [...pattern.trim().toUpperCase()].map((char) => {
    /** digit 为当前槽位要求的技能等级数字。 */
    const digit = Number(char);
    return Number.isInteger(digit) && digit >= 1 && digit <= 6 ? digit : null;
  });
}

/**
 * 估算将技能从初始 1 级升至目标模板所需的黑蛋数量。
 * @param levels 逐槽位技能等级要求数组。
 * @param rarity 式神稀有度，R/SR/N 卡不消耗黑蛋。
 * @returns 预计黑蛋消耗数量。
 */
export function estimateBlackEggs(
  levels: readonly (number | null)[],
  rarity: ShikigamiRarity,
): number {
  if (!BLACK_EGG_RARITIES.has(rarity)) return 0;
  /** total 累加各明确要求槽位高于 1 级的技能升级次数。 */
  let total = 0;
  for (const level of levels) {
    if (level !== null && level > 1) total += level - 1;
  }
  return total;
}

/**
 * 将人工核验配置转换为对外展示的完整技能养成建议对象。
 * @param profile 人工核验的技能养成配置。
 * @param rarity 式神稀有度。
 * @returns 包含等级数组与黑蛋估算的技能养成建议。
 */
export function toSkillRecommendation(
  profile: AuthoredSkillProfile,
  rarity: ShikigamiRarity,
): ShikigamiSkillRecommendation {
  /** minimumLevels 与 targetLevels 分别对应可用门槛与满配目标。 */
  const minimumLevels = parseSkillPattern(profile.min);
  const targetLevels = parseSkillPattern(profile.target);
  return {
    minimumPattern: profile.min,
    targetPattern: profile.target,
    minimumLevels,
    targetLevels,
    recommendedStar: profile.star,
    estimatedBlackEggsMin: estimateBlackEggs(minimumLevels, rarity),
    estimatedBlackEggsTarget: estimateBlackEggs(targetLevels, rarity),
    summary: profile.summary,
    multiCopyNote: profile.multiCopyNote ?? null,
  };
}
