/**
 * @file 从账号预设实穿御魂推导套装组合（4+2/首领2/2+2+2）、2/4/6主属性及参考面板约束。
 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { CharacterRecord } from '../../../shared/types/character-types';
import { singleBonus } from '../../soul-calculator/bonuses';
import {
  calculatePanel,
  emptyBonus,
  heroReferences,
  referencePanel,
  setBonus,
} from '../../soul-calculator/hero-panels';
import type { PanelBonus } from '../../soul-calculator/hero-panels';
import { soulPosition } from '../../souls/souls';
import { MAIN_ATTR_META, createDefaultSoulRequirement } from './lineup-constants';
import type { SlotSoulRequirement, SoulMainAttrKey, StatBound } from './lineup-types';

/** 首领御魂名称集合、套装字典与快照主属性反查表。 */
const BOSS_SOUL_NAMES = new Set(suitDirections['首领御魂']);
const SOUL_NAMES: Readonly<Record<string, string>> = soulCatalog;
const SNAPSHOT_KEY_TO_MAIN = new Map<string, SoulMainAttrKey>(
  MAIN_ATTR_META.map((item) => [item.snapshotKey, item.key]),
);

/** 汇总实穿御魂的主副属性、首领单件固有属性及普通两件套速度/暴击增量。@param souls 实穿御魂。@param counts 套装计数表。@returns 面板增量。 */
function sumEquippedBonus(
  souls: readonly SoulRecord[],
  counts: ReadonlyMap<string, { count: number; boss: boolean }>,
): PanelBonus {
  const bonus: PanelBonus = { ...emptyBonus };
  for (const soul of souls) {
    for (const attrs of [soul.baseAttrs, soul.randomAttrs]) {
      if (!attrs) continue;
      if (typeof attrs.speedAdditionVal === 'number') bonus.speed += attrs.speedAdditionVal;
      if (typeof attrs.critRateAdditionVal === 'number') bonus.crit += attrs.critRateAdditionVal;
    }
    const innate = singleBonus(soul);
    if (innate) {
      bonus[innate.key] += innate.value;
    }
  }
  for (const [suitId, info] of counts.entries()) {
    if (info.boss || info.count < 2) continue;
    const effect = setBonus(suitId);
    if (effect) bonus[effect.key] += effect.value * (info.count >= 6 ? 2 : 1);
  }
  return bonus;
}

/** 从实穿御魂列表推导御魂套装模式、2/4/6主属性及参考面板约束。@param souls 实穿御魂。@param hero 式神实例。@returns 御魂要求。 */
export function deriveSoulRequirementFromEquipped(
  souls: readonly SoulRecord[],
  hero: CharacterRecord | null,
): SlotSoulRequirement {
  const base = createDefaultSoulRequirement();
  if (souls.length === 0) {
    return { ...base, enabled: false, pattern: 'none', main2: [], main4: [], main6: [] };
  }
  const counts = new Map<string, { count: number; boss: boolean }>();
  for (const soul of souls) {
    const suitId = soul.suitId ? String(soul.suitId) : '';
    if (!suitId) continue;
    const prev = counts.get(suitId);
    counts.set(suitId, {
      count: (prev?.count ?? 0) + 1,
      boss: BOSS_SOUL_NAMES.has(SOUL_NAMES[suitId] ?? soul.name ?? ''),
    });
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1].count - a[1].count);
  const mainEntry = sorted.find(([, info]) => !info.boss && info.count >= 4);
  const subEntry = sorted.find(([id, info]) => id !== mainEntry?.[0] && info.count >= 2);
  let pattern: SlotSoulRequirement['pattern'] = 'broken';
  let mainSetId: string | null = mainEntry?.[0] ?? null;
  let subSetId: string | null = null;
  let thirdSetId: string | null = null;
  if (mainEntry) {
    pattern = '4+2';
    subSetId = subEntry?.[0] ?? null;
  } else {
    const pairs = sorted.filter(([, info]) => info.count >= 2);
    if (pairs.length === 3) {
      pattern = '2+2+2';
      mainSetId = pairs[0][0];
      subSetId = pairs[1][0];
      thirdSetId = pairs[2][0];
    } else if (pairs.some(([, info]) => info.boss)) {
      pattern = 'boss2';
      subSetId = pairs.find(([, info]) => info.boss)?.[0] ?? null;
    }
  }
  const pickPos = (pos: 2 | 4 | 6): SoulMainAttrKey[] => {
    const piece = souls.find((item) => soulPosition(item.equipId) === pos);
    const key = piece?.baseAttrs ? Object.keys(piece.baseAttrs)[0] : undefined;
    const mapped = key ? SNAPSHOT_KEY_TO_MAIN.get(key) : undefined;
    return mapped ? [mapped] : [];
  };
  const bounds: StatBound[] = [];
  const refEntry = hero
    ? heroReferences.find((item) => item.id === String(hero.heroId))
    : undefined;
  /** 不可觉醒稀有度（SP/UR/N）实机 awake 常为 1 或 0，只要满六星 40 级即对应唯一默认裸面板；可觉醒式神须已觉醒。 */
  const matchesDefaultPanel =
    (hero?.star ?? 6) === 6 &&
    (hero?.level ?? 40) === 40 &&
    (!refEntry?.canAwaken || (hero?.awake ?? 1) !== 0);
  if (refEntry && matchesDefaultPanel) {
    const panel = calculatePanel(referencePanel(refEntry), sumEquippedBonus(souls, counts));
    bounds.push({ stat: 'speed', min: Math.floor(panel.speed), max: Math.ceil(panel.speed) });
    if (panel.crit >= 0.995) bounds.push({ stat: 'crit', min: 100, max: null });
  }
  return {
    ...base,
    enabled: true,
    pattern,
    mainSetId,
    subSetId,
    thirdSetId,
    twoPieceEffect: null,
    main2: pickPos(2),
    main4: pickPos(4),
    main6: pickPos(6),
    bounds,
  };
}
