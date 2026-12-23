/** @file 核验不同页面的精度交替调用互不影响，非法设置及非有限数值保持统一语义。 */
import { expect, it } from 'vitest';
import { formatDisplayNumber } from '../src/shared/number-format';

it('零至六位精度交替调用，返回已约定的舍入结果，不串用其他页面的小数位数', () => {
  /** digits 覆盖全部合法精度，并回到先前精度模拟整理页与其他页面交替渲染。 */
  const digits = [0, 1, 2, 3, 4, 5, 6, 2, 6, 0];
  expect(digits.map((precision) => formatDisplayNumber(1234.567891, precision))).toEqual([
    '1235',
    '1234.6',
    '1234.57',
    '1234.568',
    '1234.5679',
    '1234.56789',
    '1234.567891',
    '1234.57',
    '1234.567891',
    '1235',
  ]);
});

it.each([-1, 7, NaN, Infinity, 1.5])(
  '非法精度 %s 回退默认四位，未知数值与负零语义不变',
  (digits) => {
    expect(formatDisplayNumber(1.234567, digits)).toBe('1.2346');
    expect(formatDisplayNumber(1.234567, 2)).toBe('1.23');
    expect(formatDisplayNumber(1.234567, digits)).toBe('1.2346');
    expect(formatDisplayNumber(NaN, digits)).toBe('未知');
    expect(formatDisplayNumber(Infinity, digits)).toBe('未知');
    expect(formatDisplayNumber(-Infinity, digits)).toBe('未知');
    expect(formatDisplayNumber(-0.00001, 2)).toBe('0');
  },
);
