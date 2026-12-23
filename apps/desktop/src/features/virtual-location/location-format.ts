/** @file 虚拟定位中“游戏当前坐标”的格式化：从脚本返回的原值判断经纬度顺序后展示。 */
import type { LocationOutcome } from './location-service';

/** 脚本返回的单个坐标记录：容器类型与两个数字，顺序以游戏实际为准。 */
interface PairRecord {
  readonly values?: readonly number[];
}

/**
 * 把脚本返回的 win32_pos 转成“纬度, 经度”文本。
 * 顺序按“绝对值大于 90 的一项是经度”判断，无法判断时按纬度在前展示。
 * @param outcome 一次操作的结果。
 * @returns 展示文本；尚无定位返回“暂无定位”，没有数据返回空串。
 */
export function formatCurrent(outcome: LocationOutcome): string {
  if (!outcome.current || !('win32_pos' in outcome.current)) return '';
  const record = outcome.current['win32_pos'] as PairRecord | null;
  const values = record?.values;
  if (!values || values.length !== 2) return '暂无定位';
  const [first = 0, second = 0] = values;
  const lngFirst = Math.abs(first) > 90 && Math.abs(second) <= 90;
  const lat = lngFirst ? second : first;
  const lng = lngFirst ? first : second;
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}
