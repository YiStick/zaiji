/**
 * @file 提供 `#TA#` 阴阳师与式神槽位编解码以及兼容差异统计，并重导出 Base64 与御魂映射工具。
 */
import { SOUL_METRIC_TO_TA_METRIC_ID } from '../../../shared/model/soul-metric-catalog';
import {
  LINEUP_STAT_META,
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from './lineup-constants';
import { resolveSlotCalculatorMetric } from './lineup-stat-adapter';
import type { LineupVariant, OnmyojiSlotConfig, ShikigamiSlotConfig } from './lineup-types';
import { base64ToBytes, bytesToBase64 } from './ta-base64';
import type { MsgPackValue } from './ta-msgpack';
import {
  asTaInt,
  compactTaSuitId,
  decodeTaSoulConfig,
  encodeTaSoulConfig,
  expandTaSuitId,
} from './ta-soul-mapping';

export {
  base64ToBytes,
  bytesToBase64,
  compactTaSuitId,
  decodeTaSoulConfig,
  encodeTaSoulConfig,
  expandTaSuitId,
};

/** 解码阴阳师槽位数组（索引 0）。@param raw MsgPack 数组。@returns 阴阳师配置与保留尾字段。 */
export function decodeTaOnmyojiSlot(raw: MsgPackValue): {
  readonly onmyoji: OnmyojiSlotConfig;
  readonly tail: readonly unknown[];
} {
  const base = createDefaultOnmyojiSlot();
  if (!Array.isArray(raw) || raw.length < 5) return { onmyoji: base, tail: [] };
  const roleId = asTaInt(raw[0], base.roleId);
  const star = asTaInt(raw[1], base.star);
  const level = asTaInt(raw[2], base.level);
  const rawSkills = Array.isArray(raw[4]) ? raw[4] : [];
  const skillIds: number[] = [];
  const skillLevels: Record<number, number> = {};
  for (const pair of rawSkills) {
    if (!Array.isArray(pair) || pair.length < 1 || typeof pair[0] !== 'number') continue;
    const rawId = Math.trunc(pair[0]);
    const fullId = rawId > 0 && rawId < 100 ? roleId * 100 + rawId : rawId;
    skillIds.push(fullId);
    skillLevels[fullId] = asTaInt(pair[1], 5);
  }
  return {
    onmyoji: {
      ...base,
      roleId,
      star,
      level,
      skillIds: skillIds.length > 0 ? skillIds : base.skillIds,
      skillLevels: skillIds.length > 0 ? skillLevels : base.skillLevels,
      hunlingId: null,
      hunlingMarks: [],
    },
    tail: raw.slice(5),
  };
}

/** 编码阴阳师槽位为 `#TA#` 原生 7 元素数组。@param onmyoji 阴阳师配置。@param tail 透传尾字段。@returns MsgPack 数组。 */
export function encodeTaOnmyojiSlot(
  onmyoji: OnmyojiSlotConfig,
  tail?: readonly unknown[],
): MsgPackValue[] {
  const skills: MsgPackValue[] = onmyoji.skillIds.slice(0, 2).map((skillId) => {
    const compactId = Math.floor(skillId / 100) === onmyoji.roleId ? skillId % 100 : skillId;
    const lv = onmyoji.skillLevels[skillId] ?? 5;
    return [compactId, lv];
  });
  const t0 = (tail?.[0] as MsgPackValue | undefined) ?? null;
  const t1 = (tail?.[1] as MsgPackValue | undefined) ?? null;
  return [onmyoji.roleId, onmyoji.star, onmyoji.level, 0, skills, t0, t1];
}

/** 解码式神槽位（索引 1~5）。@param raw 原始槽位。@param slotIndex 槽位序号（1~5）。@returns 式神配置与尾字段。 */
export function decodeTaShikigamiSlot(
  raw: MsgPackValue,
  slotIndex: number,
): { readonly slot: ShikigamiSlotConfig; readonly tail: readonly unknown[] } {
  const empty = createEmptyShikigamiSlot(slotIndex);
  if (!Array.isArray(raw) || raw.length < 6) return { slot: empty, tail: [] };
  const heroId = asTaInt(raw[0], 0);
  const rawSkills = Array.isArray(raw[4]) ? raw[4] : [1, 1, 1];
  const skills: readonly [number, number, number] = [
    asTaInt(rawSkills[0], 1),
    asTaInt(rawSkills[1], 1),
    asTaInt(rawSkills[2], 1),
  ];
  return {
    slot: {
      ...empty,
      heroId: heroId > 0 ? heroId : null,
      star: asTaInt(raw[1], 6),
      level: asTaInt(raw[2], 40),
      awake: asTaInt(raw[3], 1) !== 0,
      skills,
      soul: decodeTaSoulConfig(raw[5]),
    },
    tail: raw.slice(6),
  };
}

/** 编码式神槽位为 `#TA#` 原生 10 元素数组。@param slot 式神配置。@param tail 透传尾字段。@returns MsgPack 数组或 null。 */
export function encodeTaShikigamiSlot(
  slot: ShikigamiSlotConfig,
  tail?: readonly unknown[],
): MsgPackValue {
  if (slot.heroId === null) return null;
  const paddedTail: MsgPackValue[] = [0, 1, 2, 3].map(
    (idx) => (tail?.[idx] as MsgPackValue | undefined) ?? null,
  );
  return [
    slot.heroId,
    slot.star,
    slot.level,
    slot.awake ? 1 : 0,
    [slot.skills[0] ?? 1, slot.skills[1] ?? 1, slot.skills[2] ?? 1],
    encodeTaSoulConfig(slot.soul),
    ...paddedTail,
  ];
}

/** 判断槽位额外属性是否包含 `#TA#` 协议未收录的扩展项。@param slot 式神槽位。@returns 存在扩展额外属性返回 true。 */
function hasTaUnsupportedExtra(slot: ShikigamiSlotConfig): boolean {
  const { extra } = slot.soul;
  return Boolean(
    extra.hpRate ||
    extra.hpFlat ||
    extra.defenseRate ||
    extra.defenseFlat ||
    extra.speed ||
    extra.effectHit ||
    extra.effectResist,
  );
}

/** 统计当前档位中 `#TA#` 协议尚未覆盖的扩展字段，保证导出过程完全透明。@param variant 档位。@param totalVariants 文档档位总数。@returns 未覆盖字段清单。 */
export function collectUnsupportedByTaFields(
  variant: LineupVariant,
  totalVariants = 1,
): readonly string[] {
  const unsupported: string[] = [];
  if (totalVariants > 1) unsupported.push('多配置档位（#TA# 仅导出当前选中档位）');
  if (variant.slots.some((s) => s.soul.bounds.some((b) => (b.min !== null) !== (b.max !== null)))) {
    unsupported.push('单边属性区间（仅下限或仅上限）');
  }
  if (
    variant.slots.some((s) => s.soul.bounds.some((b) => !Object.hasOwn(LINEUP_STAT_META, b.stat)))
  ) {
    unsupported.push('组合指标上下限约束（如伤害/治疗/命中+抵抗）');
  }
  if (
    variant.slots.some(
      (s) =>
        s.soul.enabled &&
        SOUL_METRIC_TO_TA_METRIC_ID[resolveSlotCalculatorMetric(s.soul)] === undefined,
    )
  ) {
    unsupported.push('扩展计算指标（最高防御 / 最高命中+抵抗 / 最高暴击）');
  }
  if (variant.slots.some(hasTaUnsupportedExtra)) {
    unsupported.push('扩展额外属性（生命/防御/速度/命中/抵抗加成）');
  }
  if (variant.slots.some((s) => s.soul.damageBonusMode === 'with-set-bonus')) {
    unsupported.push('套装/首领对怪增伤口径与狂骨鬼火数');
  }
  if (variant.slots.some((s) => s.soul.unequippedOnly === true))
    unsupported.push('仅未装备御魂筛选');
  if (variant.slots.some((s) => s.soul.excludeOccupied === true)) {
    unsupported.push('排除其他已启用阵容占用');
  }
  if (variant.slots.some((s) => s.soul.pattern === '2+2+2' || Boolean(s.soul.thirdSetId))) {
    unsupported.push('2+2+2 或多组具体两件套组合');
  }
  if (variant.onmyoji.hunlingId !== null || variant.onmyoji.hunlingMarks.length > 0) {
    unsupported.push('契灵与术印配置');
  }
  if (variant.onmyoji.aiSkill !== 'auto' || variant.slots.some((s) => s.aiSkill !== 'auto')) {
    unsupported.push('技能行动锁（锁一/二/三/四技能）');
  }
  if (variant.relations.length > 0) unsupported.push('跨成员配速与面板相对约束');
  if (variant.flowSteps.length > 0) unsupported.push('分波次战斗流程节点');
  if (variant.slots.some((s) => s.substitutes.length > 0)) unsupported.push('槽位替代式神列表');
  return unsupported;
}
