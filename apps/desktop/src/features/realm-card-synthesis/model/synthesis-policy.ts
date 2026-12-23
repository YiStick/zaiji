/** @file 库存排单与模拟共用的底卡顺序、保三星低星配对与低星计数工具。 */
import type {
  RealmCardStar,
  StarCounts,
  SynthesisInventory,
  SynthesisMaterialPool,
} from './synthesis-inventory';
import { keepsFourStar } from './synthesis-preferences';
import type { SynthesisPreferences } from './synthesis-preferences';

/** 底卡与辅料均从对应类别的库存扣取。 */
export type SynthesisMaterialStock = Pick<SynthesisInventory, SynthesisMaterialPool>;

/** 一高两低洗卡的候选材料档位。 */
export interface SynthesisBase {
  /** 该配方使用的同类材料池。 */
  readonly pool: SynthesisMaterialPool;
  /** 目标底卡的星级。 */
  readonly star: RealmCardStar;
}

/** 材料池固定优先序：先非太阴（必出变异），再太阴（搏变异）。 */
export const SYNTHESIS_POOLS = ['variant', 'taiyin'] as const;

/** 保三星低星配对序：在不减少总配对数的前提下，优先耗尽一二星、尽量保全三星胚胎。 */
export const LOW_PAIRS = [
  [1, 1],
  [1, 2],
  [2, 2],
  [1, 3],
  [2, 3],
  [3, 3],
] as const;

/** 统计可用的一至三星辅料总张数。@param counts 同池的星级数量。@returns 低星辅料总张数。 */
export function synthesisLowCount(counts: Readonly<StarCounts>): number {
  return counts[1] + counts[2] + counts[3];
}

/** 生成当前偏好下的一高两低主洗卡底卡顺序。@param preferences 两级目标与保护规则。@returns 按优先级排列的底卡清单。 */
export function synthesisBaseOrder(preferences: SynthesisPreferences): readonly SynthesisBase[] {
  if (preferences.strategy === 'six-star') {
    /** 多 6 星模式只将六星放入首梯队，零散五星留待冲 6/5 升星后再判定。 */
    return SYNTHESIS_POOLS.map((pool) => ({ pool, star: 6 }));
  }
  /** 多数量模式下仅当当前留用规则会保护四星成品时，才安排四星一高两低洗卡。 */
  const stars: readonly RealmCardStar[] = keepsFourStar(preferences) ? [6, 5, 4] : [6, 5];
  return SYNTHESIS_POOLS.flatMap((pool) => stars.map((star) => ({ pool, star })));
}
