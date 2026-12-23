/** @file 按角色计算超过保存上限的历史记录，保留最新快照。 */
import type { ArchiveRecord } from './archive-model';

/**
 * 按保存时间为每个角色计算应移除的历史记录。
 * @param records 需要检查的本地快照。
 * @param limit 每个角色保留的份数，空值表示不限。
 * @returns 超出上限的快照编号。
 */
export function excessArchiveIds(records: ArchiveRecord[], limit: number | null): string[] {
  if (limit === null) return [];
  /** groups 按稳定角色身份分组，避免不同角色互相挤占限额。 */
  const groups = new Map<string, ArchiveRecord[]>();
  for (const record of records) {
    /** group 是该角色已经归集的历史记录。 */
    const group = groups.get(record.accountKey) ?? [];
    group.push(record);
    groups.set(record.accountKey, group);
  }
  return [...groups.values()].flatMap((group) =>
    group
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.id.localeCompare(a.id))
      .slice(limit)
      .map((record) => record.id),
  );
}

/**
 * 验证每个角色的快照上限。
 * @param value 待校验的外部输入。
 * @returns 不限或正安全整数时为真。
 */
export function validArchiveLimit(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1);
}
