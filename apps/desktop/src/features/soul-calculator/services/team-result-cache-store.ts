/** @file 整队联合配装最近结果的浏览器本地存储适配，异常时静默降级不阻塞求解。 */
import {
  decodeCachedTeamCalculation,
  teamResultCacheKey,
  type CachedTeamCalculation,
} from '../model/team-result-cache';

/** 读取最近一次整队配装缓存。@returns 合法缓存或 null。 */
export function readCachedTeamCalculation(): CachedTeamCalculation | null {
  try {
    const text = localStorage.getItem(teamResultCacheKey);
    return text && text.length <= 2000000 ? decodeCachedTeamCalculation(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** 写入整队配装缓存。@param value 已完成整队快照。@returns 是否落盘成功。 */
export function writeCachedTeamCalculation(value: CachedTeamCalculation): boolean {
  try {
    const text = JSON.stringify(value);
    if (text.length > 2000000) return false;
    localStorage.setItem(teamResultCacheKey, text);
    return true;
  } catch {
    return false;
  }
}

/** 清除本地整队配装缓存（用于显式重置整队）。 */
export function clearCachedTeamCalculation(): void {
  try {
    localStorage.removeItem(teamResultCacheKey);
  } catch {
    /* 存储不可用时静默忽略。 */
  }
}
