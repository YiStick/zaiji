/** @file 统一显示小数的舍入、未知值与末尾零处理，不改变计算或排序的原始数据。 */
/** 默认最多四位，允许用户选择零至六位。 */
export const defaultNumberDigits = 4;
export const maximumNumberDigits = 6;

/** 格式化器按受支持的精度延迟创建；语言固定，缓存最多保存零至六位的七个实例。 */
const numberFormatters = new Map<number, Intl.NumberFormat>();

/** 校验显示精度。@param value 外部设置值。@returns 是否为受支持的小数位数。 */
export function validNumberDigits(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= maximumNumberDigits
  );
}

/**
 * 格式化展示数值，整数及末尾零不补小数，负零显示为零。
 * @param value 展示单位下的数值，百分比应由调用方先乘 100。
 * @param digits 允许的最大小数位；非法设置使用默认值。
 * @returns 无分组符号的数字文本，非有限值显示未知。
 */
export function formatDisplayNumber(value: number, digits = defaultNumberDigits): string {
  if (!Number.isFinite(value)) return '未知';
  /** precision 归一化非法设置，formatter 在同精度的连续属性展示中复用。 */
  const precision = validNumberDigits(digits) ? digits : defaultNumberDigits;
  let formatter = numberFormatters.get(precision);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      useGrouping: false,
      maximumFractionDigits: precision,
      minimumFractionDigits: 0,
    });
    numberFormatters.set(precision, formatter);
  }
  /** text 只负责显示层舍入，排序和约束不读取此文本。 */
  const text = formatter.format(value);
  return Number(text) === 0 ? '0' : text;
}
