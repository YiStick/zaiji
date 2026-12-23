/** @file 将声明式逐套式神流派规格展开为标准 `SoulRuleGroup`。 */
import type {
  SlotMainPair,
  SoulArchetypeCode,
  SoulRuleGroup,
  SoulRuleTier,
} from './rule-preset-types';
import { SLOT_PRESETS } from './soul-archetype-slots';
import { SOUL_ARCHETYPE_MAP } from './soul-archetypes';

/** 单条逐套规则的声明式规格。 */
export interface SetArchetypeSpec {
  readonly code: SoulArchetypeCode;
  readonly tier: SoulRuleTier;
  readonly heroes?: readonly string[];
  readonly note?: string;
  readonly pairs?: readonly SlotMainPair[];
  readonly innateStats?: readonly string[];
  readonly core?: readonly string[];
  readonly general?: readonly string[];
}

/** 将一条声明式套装流派展开为标准 `SoulRuleGroup`。@param setName 套装名。@param spec 流派规格。@returns 规则组。 */
export function buildSetGroup(setName: string, spec: SetArchetypeSpec): SoulRuleGroup {
  const def = SOUL_ARCHETYPE_MAP[spec.code];
  const suffix =
    spec.pairs === SLOT_PRESETS.a9HitOnly || spec.pairs === SLOT_PRESETS.a2HitOnly
      ? '（4命）'
      : spec.pairs === SLOT_PRESETS.a10ResOnly
        ? '（4抗）'
        : spec.pairs === SLOT_PRESETS.a9SpdHit
          ? '（2速/4命）'
          : spec.pairs === SLOT_PRESETS.a10SpdRes
            ? '（2速/4抗）'
            : '';
  return {
    id: `set-${setName}-${spec.code.toLowerCase()}`,
    name: `${def.shortLabel}${suffix}`,
    enabled: true,
    description: spec.note ?? def.description,
    setNames: [setName],
    slotMainPairs: [...(spec.pairs ?? def.defaultSlotMainPairs)],
    innateStats: [...(spec.innateStats ?? [])],
    coreSubstats: [...(spec.core ?? def.coreSubstats)],
    generalSubstats: [...(spec.general ?? def.generalSubstats)],
    requiredAllSubstats: [],
    forbiddenSubstats: [],
    minEffectiveScore: def.extremeSingleAttr ? 5 : 6,
    minEffectiveUpgrades: def.extremeSingleAttr ? 4 : 3,
    extremeSingleAttr: def.extremeSingleAttr,
    archetype: spec.code,
    heroes: [...(spec.heroes ?? def.defaultHeroes)],
    ruleTier: spec.tier,
  };
}
