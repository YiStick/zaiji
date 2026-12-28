/** @file NumberInput 精度舍入、上下限夹紧、负零归一与草稿格式化纯函数辅助。 */

/** 允许的数值小数位精度档位（整数 / 1 位小数如暴伤 / 2 位小数如速度）。 */
export type NumberPrecision = 0 | 1 | 2;

/**
 * 将 `-0` 归一化为正零 `0`，避免 `Object.is(-0, 0)` 或序列化符号漂移。
 * @param val 待归一化数值。
 * @returns 消除负零后的数值。
 */
export function normalizeSignedZero(val: number): number {
  return Object.is(val, -0) ? 0 : val;
}

/**
 * 按上下限范围与小数位精度夹紧并四舍五入数值。
 * @param val 原始数值。
 * @param precision 小数位精度档位。
 * @param allowArbitraryStep 是否允许任意小数位（最多保留 6 位消除浮点尾差）。
 * @param min 可选下限。
 * @param max 可选上限。
 * @returns 夹紧并消除负零后的目标数值。
 */
export function clampAndRound(
  val: number,
  precision: NumberPrecision,
  allowArbitraryStep: boolean,
  min?: number,
  max?: number,
): number {
  let next = val;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  if (allowArbitraryStep) return normalizeSignedZero(Number(next.toFixed(6)));
  const factor = 10 ** precision;
  return normalizeSignedZero(Math.round(next * factor) / factor);
}

/**
 * 按指定小数位将受控数值格式化为输入框草稿文本。
 * @param val 当前受控数值（null 或非有限数格式化为空串）。
 * @param precision 小数位精度。
 * @param allowArbitraryStep 是否按任意精度去尾零格式化。
 * @returns 草稿字符串。
 */
export function formatNumberDraft(
  val: number | null,
  precision: number,
  allowArbitraryStep: boolean,
): string {
  if (val === null || !Number.isFinite(val)) return "";
  const clean = normalizeSignedZero(val);
  return allowArbitraryStep
    ? String(Number(clean.toFixed(6)))
    : clean.toFixed(precision);
}
