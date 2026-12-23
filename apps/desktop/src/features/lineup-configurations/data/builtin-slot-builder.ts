/**
 * @file 提供内置范例阵容的紧凑槽位构造工具，供两套内置示范阵容共用。
 */
import { createDefaultSoulRequirement } from '../model/lineup-constants';
import type {
  AiSkillPolicy,
  ExtraAttrBonus,
  ShikigamiSlotConfig,
  SoulMainAttrKey,
  SoulPatternMode,
  StatBound,
  TaMetricId,
} from '../model/lineup-types';

/** 范例槽位紧凑描述元组，便于清晰维护且控制文件长度。 */
export type BuiltinSlotSpec = readonly [
  id: string,
  heroId: number,
  skills: readonly [number, number, number],
  aiSkill: AiSkillPolicy,
  pattern: SoulPatternMode,
  mainSetId: string | null,
  subSetId: string | null,
  mains: readonly [SoulMainAttrKey, SoulMainAttrKey, SoulMainAttrKey],
  metricId: TaMetricId,
  spdRange: readonly [number, number],
  critMin: number | null,
  extra: ExtraAttrBonus,
  substitutes: readonly number[],
  note: string,
];

/** 将紧凑元组转换为完整的 `ShikigamiSlotConfig`。@param spec 范例槽位元组。@returns 式神槽位配置。 */
export function buildBuiltinSlot(spec: BuiltinSlotSpec): ShikigamiSlotConfig {
  const [
    id,
    heroId,
    skills,
    aiSkill,
    pattern,
    mainSetId,
    subSetId,
    [m2, m4, m6],
    metricId,
    [spdMin, spdMax],
    critMin,
    extra,
    substitutes,
    note,
  ] = spec;
  const bounds: StatBound[] = [{ stat: 'speed', min: spdMin, max: spdMax }];
  if (critMin !== null) bounds.push({ stat: 'crit', min: critMin, max: 100 });
  return {
    id,
    heroId,
    alias: '1号机',
    star: 6,
    level: 40,
    awake: true,
    skills,
    aiSkill,
    soul: {
      ...createDefaultSoulRequirement(),
      enabled: true,
      pattern,
      mainSetId,
      subSetId,
      main2: [m2],
      main4: [m4],
      main6: [m6],
      metricId,
      bounds,
      extra,
    },
    substitutes,
    note,
  };
}
