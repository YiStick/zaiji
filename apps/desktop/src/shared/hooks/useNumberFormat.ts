/** @file 将同一小数显示偏好提供给列表、结果与设置控件。 */
import { useSyncExternalStore } from 'react';
import { defaultNumberDigits, formatDisplayNumber } from '../number-format';
import {
  getNumberDigits,
  setNumberDigits,
  subscribeNumberDigits,
} from '../preferences/number-digits';

/** 订阅显示设置。@returns 当前精度、设置操作及统一格式化函数。 */
export function useNumberFormat() {
  /** digits 是稳定的数值快照，不参与计算器表单依赖或结果失效判断。 */
  const digits = useSyncExternalStore(
    subscribeNumberDigits,
    getNumberDigits,
    () => defaultNumberDigits,
  );
  return {
    digits,
    setDigits: setNumberDigits,
    /** 按当前偏好展示数值。@param value 展示单位下的数值。@returns 格式化文本。 */
    formatNumber: (value: number) => formatDisplayNumber(value, digits),
  };
}
