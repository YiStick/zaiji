/**
 * @file 经结构校验通过后的阵容文档白名单深拷贝与 `taPreservedMeta` / `activeVariantId` 归一化辅助。
 */
import type {
  BattleFlowStep,
  ExtraAttrBonus,
  LineupDocument,
  LineupVariant,
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
  SlotSoulRequirement,
  SpeedRelationRule,
} from '../model/lineup-types';
import { sanitizeTaPreservedMeta } from '../model/ta-preserved-serde';

const EXTRA_KEYS: ReadonlyArray<keyof ExtraAttrBonus> = [
  'attackRate',
  'attackFlat',
  'crit',
  'critDamage',
  'hpRate',
  'hpFlat',
  'defenseRate',
  'defenseFlat',
  'speed',
  'effectHit',
  'effectResist',
];

/** 提取清洗后的 11 项额外属性加成副本。 */
function cloneExtraBonus(raw: ExtraAttrBonus): ExtraAttrBonus {
  const out: Partial<Record<keyof ExtraAttrBonus, number>> = {};
  for (const key of EXTRA_KEYS) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) out[key] = val;
  }
  return out;
}

/** 按白名单字段深拷贝单个式神槽位的御魂配装要求。 */
function cloneSoulRequirement(soul: SlotSoulRequirement): SlotSoulRequirement {
  return {
    enabled: soul.enabled,
    pattern: soul.pattern,
    mainSetId: soul.mainSetId ?? null,
    subSetId: soul.subSetId ?? null,
    twoPieceEffect: soul.twoPieceEffect ?? null,
    thirdSetId: soul.thirdSetId ?? null,
    main2: [...soul.main2],
    main4: [...soul.main4],
    main6: [...soul.main6],
    metricId: soul.metricId,
    ...(soul.calculatorMetric !== undefined ? { calculatorMetric: soul.calculatorMetric } : {}),
    targetScore: soul.targetScore ?? null,
    highestStat: soul.highestStat ?? null,
    ...(soul.damageBonusMode !== undefined ? { damageBonusMode: soul.damageBonusMode } : {}),
    ...(soul.kyokotsuOrbs !== undefined ? { kyokotsuOrbs: soul.kyokotsuOrbs } : {}),
    bounds: soul.bounds.map((b) => ({ stat: b.stat, min: b.min ?? null, max: b.max ?? null })),
    extra: cloneExtraBonus(soul.extra),
    sixStarOnly: soul.sixStarOnly,
    maxLevelOnly: soul.maxLevelOnly,
    ...(soul.unequippedOnly !== undefined ? { unequippedOnly: soul.unequippedOnly } : {}),
    ...(soul.excludeOccupied !== undefined ? { excludeOccupied: soul.excludeOccupied } : {}),
  };
}

/** 按白名单字段深拷贝阴阳师与契灵槽位配置。 */
function cloneOnmyojiSlot(onm: OnmyojiSlotConfig): OnmyojiSlotConfig {
  const skillLevels: Record<number, number> = {};
  for (const [key, lv] of Object.entries(onm.skillLevels)) {
    const numKey = Number(key);
    if (Number.isFinite(numKey) && typeof lv === 'number' && Number.isFinite(lv)) {
      skillLevels[numKey] = lv;
    }
  }
  return {
    roleId: onm.roleId,
    star: onm.star,
    level: onm.level,
    skillIds: [...onm.skillIds],
    skillLevels,
    aiSkill: onm.aiSkill,
    hunlingId: onm.hunlingId ?? null,
    hunlingShiny: onm.hunlingShiny,
    hunlingMarks: [...onm.hunlingMarks],
    speed: onm.speed,
    note: onm.note,
  };
}

/** 按白名单字段深拷贝式神槽位配置。 */
function cloneShikigamiSlot(slot: ShikigamiSlotConfig): ShikigamiSlotConfig {
  return {
    id: slot.id,
    heroId: slot.heroId,
    alias: slot.alias,
    star: slot.star,
    level: slot.level,
    awake: slot.awake,
    skills: [...slot.skills],
    aiSkill: slot.aiSkill,
    soul: cloneSoulRequirement(slot.soul),
    substitutes: [...slot.substitutes],
    note: slot.note,
  };
}

/** 按白名单字段深拷贝跨成员面板配速关系规则。 */
function cloneRelation(rel: SpeedRelationRule): SpeedRelationRule {
  return {
    id: rel.id,
    leftSlotId: rel.leftSlotId,
    rightSlotId: rel.rightSlotId,
    stat: rel.stat,
    operator: rel.operator,
    ...(rel.scale !== undefined ? { scale: rel.scale } : {}),
    ...(rel.offset !== undefined ? { offset: rel.offset } : {}),
    ...(rel.label !== undefined ? { label: rel.label } : {}),
  };
}

/** 按白名单字段深拷贝单步战斗流程节点。 */
function cloneFlowStep(step: BattleFlowStep): BattleFlowStep {
  return {
    id: step.id,
    wave: step.wave,
    actorSlotId: step.actorSlotId,
    action: step.action,
    targetMark: step.targetMark,
    condition: step.condition,
    detail: step.detail,
  };
}

/** 按白名单字段深拷贝已通过结构校验的阵容文档，剥离未知字段并清洗 `taPreservedMeta`。 */
export function cloneValidatedLineupDocument(rec: LineupDocument): LineupDocument {
  const variants: LineupVariant[] = rec.variants.map((v) => {
    const cleanMeta = sanitizeTaPreservedMeta(v.taPreservedMeta);
    return {
      id: v.id,
      name: v.name,
      tag: v.tag,
      officialLongCode: v.officialLongCode,
      officialShortCode: v.officialShortCode,
      preferredCopyTrack: v.preferredCopyTrack,
      onmyoji: cloneOnmyojiSlot(v.onmyoji),
      slots: v.slots.map(cloneShikigamiSlot),
      relations: v.relations.map(cloneRelation),
      flowSteps: v.flowSteps.map(cloneFlowStep),
      ...(cleanMeta ? { taPreservedMeta: cleanMeta } : {}),
    };
  });
  const activeVariantId =
    typeof rec.activeVariantId === 'string' && variants.some((v) => v.id === rec.activeVariantId)
      ? rec.activeVariantId
      : variants[0].id;
  return {
    id: rec.id,
    title: rec.title,
    category: rec.category,
    difficulty: rec.difficulty,
    author: rec.author,
    summary: rec.summary,
    starred: rec.starred,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    activeVariantId,
    variants,
  };
}
