/** @file 校验可选资源预读成本，报告读取字节和实际时间，不推断缓存命中率。 */

/** 本轮准备的数值报告，无路径、账号或文件列表。 */
export interface LaunchPreparation {
  /** 预算字节和实际读取字节。 */ budget_bytes: number;
  read_bytes: number;
  /** 成功打开的入口数和实际耗时毫秒。 */ file_count: number;
  elapsed_ms: number;
}

/** 提取诊断允许字段；报告损坏不改变游戏启动结果。
 * @param value 原生未知报告。
 * @returns 合法报告；不合法时不记录。
 */
export function parseLaunchPreparation(value: unknown): LaunchPreparation | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  /** item在所有数字通过边界检查前保持未知。 */
  const item = value as Record<string, unknown>;
  for (const key of ['budget_bytes', 'read_bytes', 'file_count', 'elapsed_ms']) {
    if (typeof item[key] !== 'number' || !Number.isFinite(item[key]) || Number(item[key]) < 0)
      return undefined;
  }
  if (
    !Number.isSafeInteger(item.read_bytes) ||
    !Number.isSafeInteger(item.budget_bytes) ||
    Number(item.budget_bytes) > 64 * 1024 * 1024 ||
    Number(item.read_bytes) > Number(item.budget_bytes) ||
    !Number.isInteger(item.file_count) ||
    Number(item.file_count) > 4
  )
    return undefined;
  return {
    budget_bytes: Number(item.budget_bytes),
    read_bytes: Number(item.read_bytes),
    file_count: Number(item.file_count),
    elapsed_ms: Number(item.elapsed_ms),
  };
}
