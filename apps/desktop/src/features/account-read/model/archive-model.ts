/** @file 档案记录与角色归档身份的纯数据契约。 */
import { resolveSnapshotAccountKey } from '../../../shared/identity/account-key';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** 一次持久化的角色读取记录。 */
export interface ArchiveRecord {
  /** 本条记录的唯一标识。 */
  id: string;
  /** 区服与角色编号组成的稳定身份。 */
  accountKey: string;
  /** 写入本机的时间。 */
  savedAt: string;
  /** 原始读取快照。 */
  snapshot: AccountSnapshot;
}

/**
 * 生成角色身份；缺少区服或角色编号时不得合并不同角色。
 * 保留既有 `accountKey` 导出名以兼容历史引用，内部委托共享身份键模块单一实现。
 * @param snapshot 待读取或归档的账号快照。
 * @returns 稳定身份，无法确认时返回空值。
 */
export function accountKey(snapshot: AccountSnapshot): string | null {
  return resolveSnapshotAccountKey(snapshot);
}
