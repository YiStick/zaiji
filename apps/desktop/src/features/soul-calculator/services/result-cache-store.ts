/** @file 最后一次计算的浏览器存储适配，存储异常时保留当前会话。 */
import type { CachedCalculation } from '../model/result-cache';
import { decodeCachedCalculation, resultCacheKey } from '../model/result-cache';

/** 读取最近结果。@returns 合法缓存或空；损坏和禁用存储均不阻止计算。 */
export function readCachedCalculation(): CachedCalculation | null {
  try {
    const text = localStorage.getItem(resultCacheKey);
    return text && text.length <= 2000000 ? decodeCachedCalculation(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** 保存结果。@param value 已完成的计算快照。@returns 是否持久保存成功。 */
export function writeCachedCalculation(value: CachedCalculation): boolean {
  try {
    /** 结果列表只存一次；写入上限与读取上限保持一致。 */
    const text = JSON.stringify({ ...value, outcome: { ...value.outcome, result: null } });
    if (text.length > 2000000) return false;
    localStorage.setItem(resultCacheKey, text);
    return true;
  } catch {
    return false;
  }
}
