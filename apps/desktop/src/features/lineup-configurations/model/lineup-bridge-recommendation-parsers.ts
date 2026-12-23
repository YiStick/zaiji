/**
 * @file 推荐阵容桥接字段解析辅助：将规范式神名、行动锁、御魂套装、主属性简写与配速转为阵容配置结构。
 */
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { isBossSuitId } from '../../../shared/catalog/soul-suit-index';
import type { RecommendationMember } from '../../lineup-recommendations/catalog';
import { POSITION_MAIN_ATTRS } from './lineup-constants';
import type {
  AiSkillPolicy,
  SlotSoulRequirement,
  SoulMainAttrKey,
  StatBound,
} from './lineup-types';

/** 二四六号位主属性单字简写映射表。 */
const SHORT_MAIN_ATTR_MAP: Readonly<Record<string, SoulMainAttrKey>> = {
  攻: 'attackRate',
  速: 'speed',
  生: 'hpRate',
  防: 'defenseRate',
  命: 'effectHit',
  抗: 'effectResist',
  暴: 'crit',
  爆: 'critDamage',
};

/** 按图鉴规范中文名反查式神编号。@param name 规范式神名。@returns heroId 或 null。 */
export function lookupHeroIdByCanonicalName(name: string): number | null {
  const cleaned = name.replace(/[（(].*?[)）]/g, '').trim();
  for (const [id, entry] of Object.entries(shikigamiCatalog)) {
    if (entry.name === cleaned) return Number(id);
  }
  return null;
}

/** 按阴阳师/英杰名反查角色编号。@param name 规范名或斜线备选名。@returns 匹配到的 roleId，未命中返回晴明(10)。 */
export function lookupRoleIdByName(name: string): number {
  const first = name.split('/')[0].trim();
  for (const [id, entry] of roleCatalog.entries()) {
    if (entry.name === first) return Number(id);
  }
  return 10;
}

/** 将推荐行动文案映射为阵容配置行动锁。@param action 行动策略文本。@returns 行动锁枚举。 */
export function parseActionPolicy(action: string): AiSkillPolicy {
  if (/普攻|锁1|锁一/.test(action)) return 's1';
  if (/锁2|锁二/.test(action)) return 's2';
  if (/锁3|锁三|开三/.test(action)) return 's3';
  return 'auto';
}

/** 按三字主属性简写解析合法的 2/4/6 主属性。@param text 如「攻攻爆」「防防暴」。@returns 三位置主属性数组。 */
function parseMain246(text: string | null): {
  readonly main2: readonly SoulMainAttrKey[];
  readonly main4: readonly SoulMainAttrKey[];
  readonly main6: readonly SoulMainAttrKey[];
} {
  const chars = Array.from((text ?? '').trim()).filter((ch) => ch in SHORT_MAIN_ATTR_MAP);
  if (chars.length < 3) return { main2: [], main4: [], main6: [] };
  const pick = (pos: 2 | 4 | 6, ch: string): readonly SoulMainAttrKey[] => {
    const key = SHORT_MAIN_ATTR_MAP[ch];
    return key && POSITION_MAIN_ATTRS[pos].includes(key) ? [key] : [];
  };
  return {
    main2: pick(2, chars[0]),
    main4: pick(4, chars[1]),
    main6: pick(6, chars[2]),
  };
}

/** 从配速说明提取明确的速度上下限（忽略相对式神公式如 >雪×0.95）。@param speed 配速原文。@returns 速度约束列表。 */
function parseSpeedBounds(speed: string | null): readonly StatBound[] {
  if (!speed) return [];
  const range = speed.match(/(\d{2,3}(?:\.\d+)?)\s*[-–~～]\s*(\d{2,3}(?:\.\d+)?)/);
  if (range) {
    return [{ stat: 'speed', min: Number(range[1]), max: Number(range[2]) }];
  }
  const gt = speed.match(/[>≥＞]\s*(\d{2,3}(?:\.\d+)?)/);
  const lt = speed.match(/[<≤＜]\s*(\d{2,3}(?:\.\d+)?)/);
  if (gt || lt) {
    return [{ stat: 'speed', min: gt ? Number(gt[1]) : null, max: lt ? Number(lt[1]) : null }];
  }
  return [];
}

/**
 * 将已核实御魂套装、主属性与速度约束写入槽位御魂配置。
 * @param base 默认御魂配置。
 * @param member 推荐成员。
 * @returns 更新后的御魂配置。
 */
export function buildRecommendationSoulRequirement(
  base: SlotSoulRequirement,
  member: RecommendationMember,
): SlotSoulRequirement {
  const { main2, main4, main6 } = parseMain246(member.mainStats);
  const bounds = parseSpeedBounds(member.speed);
  const sets = member.soulSets ?? [];
  const mappedIds = sets.flatMap((item) => (item.id ? [item.id] : []));
  const hasBroken =
    mappedIds.length === 0 &&
    (sets.some((item) => item.name.includes('散件')) || Boolean(member.soulText?.includes('散件')));

  let enabled = base.enabled;
  let pattern = base.pattern;
  let mainSetId: string | null = base.mainSetId;
  let subSetId: string | null = base.subSetId;

  if (mappedIds.length >= 2) {
    const nonBoss = mappedIds.find((id) => !isBossSuitId(id)) ?? mappedIds[0];
    const second = mappedIds.find((id) => id !== nonBoss) ?? null;
    enabled = true;
    pattern = '4+2';
    mainSetId = nonBoss;
    subSetId = second;
  } else if (mappedIds.length === 1) {
    const only = mappedIds[0];
    enabled = true;
    if (isBossSuitId(only)) {
      pattern = 'boss2';
      mainSetId = null;
      subSetId = only;
    } else {
      pattern = '4+2';
      mainSetId = only;
      subSetId = null;
    }
  } else if (hasBroken) {
    enabled = true;
    pattern = 'broken';
    mainSetId = null;
    subSetId = null;
  } else if (main2.length || main4.length || main6.length || bounds.length) {
    enabled = true;
  }

  return { ...base, enabled, pattern, mainSetId, subSetId, main2, main4, main6, bounds };
}
