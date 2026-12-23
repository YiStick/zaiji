/** @file 归并各合成分支的极值，并在计算量过大时提供保守的库存边界。 */
import { SIMULATION_METRICS } from './simulation-types';
import type { SimulationBounds, SimulationOutcome } from './simulation-types';
import { CARD_TYPE } from './synthesis-card-types';
import type { KeptStarFloor } from './synthesis-preferences';

/** 每个指标先存下限，固定偏移后存相应上限（依次对应 times/kept/taiko/fish/taiko6/taiko5/taiko4/fish6/fish5）。 */
const METRIC_COUNT = SIMULATION_METRICS.length;

/** 创建归并空间。@returns 全零的上下界定长整型数组（压缩 35 万状态内存占用）。 */
export function emptySimulationBounds(): Int32Array {
  return new Int32Array(2 * METRIC_COUNT);
}

/** 合并一手及之后的范围（按固定下标零字符串分配更新）。 */
export function mergeSimulationBounds(
  target: Int32Array,
  follow: ArrayLike<number>,
  outcome: SimulationOutcome,
  kept: boolean,
  first: boolean,
): void {
  /** isTaiko 与 starIdx 按固定指标顺序定位本次产物的增量下标，避免每分支拼接字符串。 */
  const isTaiko = outcome.type === CARD_TYPE.taiko;
  const kindIdx = kept ? (isTaiko ? 2 : 3) : -1;
  let starIdx = -1;
  if (kept) {
    if (isTaiko)
      starIdx = outcome.star === 6 ? 4 : outcome.star === 5 ? 5 : outcome.star === 4 ? 6 : -1;
    else starIdx = outcome.star === 6 ? 7 : outcome.star === 5 ? 8 : -1;
  }
  for (let index = 0; index < METRIC_COUNT; index += 1) {
    const gain =
      index === 0 || (kept && (index === 1 || index === kindIdx || index === starIdx)) ? 1 : 0;
    const lower = follow[index] + gain;
    const upper = follow[index + METRIC_COUNT] + gain;
    if (first) {
      target[index] = lower;
      target[index + METRIC_COUNT] = upper;
    } else {
      if (lower < target[index]) target[index] = lower;
      if (upper > target[index + METRIC_COUNT]) target[index + METRIC_COUNT] = upper;
    }
  }
}

/** 换成带业务名称的结果。@param values 内部上下界数组。@returns 页面使用的分项范围。 */
export function describeSimulationBounds(values: ArrayLike<number>): SimulationBounds {
  return {
    times: [values[0], values[METRIC_COUNT]],
    kept: [values[1], values[1 + METRIC_COUNT]],
    taiko: [values[2], values[2 + METRIC_COUNT]],
    fish: [values[3], values[3 + METRIC_COUNT]],
    taiko6: [values[4], values[4 + METRIC_COUNT]],
    taiko5: [values[5], values[5 + METRIC_COUNT]],
    taiko4: [values[6], values[6 + METRIC_COUNT]],
    fish6: [values[7], values[7 + METRIC_COUNT]],
    fish5: [values[8], values[8 + METRIC_COUNT]],
  };
}

/** 库存太大时提供可达范围的外界。 */
export function encloseSimulationBounds(
  times: number,
  kept: number,
  taikoFloor: KeptStarFloor,
  fishFloor: KeptStarFloor,
): Int32Array {
  const result = emptySimulationBounds();
  result[0] = 1;
  for (let index = 0; index < METRIC_COUNT; index += 1) {
    const metric = SIMULATION_METRICS[index];
    if (metric.startsWith('taiko') && taikoFloor === null) continue;
    if (metric === 'taiko4' && taikoFloor !== 4) continue;
    if (metric.startsWith('fish') && fishFloor === null) continue;
    result[index + METRIC_COUNT] = metric === 'times' ? times : kept;
  }
  return result;
}
