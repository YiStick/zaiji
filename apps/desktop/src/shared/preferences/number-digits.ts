/** @file 小数显示精度的本机偏好与跨组件订阅；导入模块时不访问存储。 */
import { defaultNumberDigits, validNumberDigits } from '../number-format';

/** 独立偏好键不与账号档案及计算参数混存。 */
export const numberDigitsKey = 'zaiji-number-digits-v1';
/** cached 延迟读取偏好；listeners 通知已挂载的列表和结果。 */
let cached: number | undefined;
const listeners = new Set<() => void>();

/** 解析存储文本。@param raw 存储或跨窗口事件中的原值。@returns 合法值或默认值。 */
function parseDigits(raw: string | null): number {
  if (raw === null || !/^\d$/.test(raw)) return defaultNumberDigits;
  const value = Number(raw);
  return validNumberDigits(value) ? value : defaultNumberDigits;
}

/** 获取稳定的偏好快照。@returns 当前小数精度，存储不可用时保留内存设置。 */
export function getNumberDigits(): number {
  if (cached !== undefined) return cached;
  try {
    cached = parseDigits(localStorage.getItem(numberDigitsKey));
  } catch {
    cached = defaultNumberDigits;
  }
  return cached;
}

/** 更新精度并立即通知界面。@param value 用户选择的精度。@returns 无返回值。 */
export function setNumberDigits(value: number): void {
  if (!validNumberDigits(value)) return;
  cached = value;
  try {
    localStorage.setItem(numberDigitsKey, String(value));
  } catch {
    /* 存储不可用时，本次仍使用内存设置。 */
  }
  listeners.forEach((listener) => listener());
}

/** 订阅本窗口和跨窗口变化。@param listener React 快照通知。@returns 取消订阅函数。 */
export function subscribeNumberDigits(listener: () => void): () => void {
  listeners.add(listener);
  /** storage 只处理相同偏好键或清空事件，不读取其他窗口的数据。 */
  function storage(event: StorageEvent): void {
    if (event.key !== numberDigitsKey && event.key !== null) return;
    cached = parseDigits(event.newValue);
    listener();
  }
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
    if (listeners.size === 0) cached = undefined;
  };
}
