/** @file 编排 hook 的辅助函数：复用共享层稳定账号键工具，并重导出纯模型跨板块聚合工具。 */
import { resolveCacheAccountKey } from '../../../shared/identity/account-key';
import type { AccountSnapshot } from '../../../shared/types/account-types';

export { buildFullAnalysisSignature, extractRadarPveCache } from '../model/analysis-aggregation';

/**
 * 为御魂分析缓存提取稳定角色身份与快照采集时间，无编号时按名称安全回退。
 * @param snapshot 当前角色快照。
 * @returns 角色键与采集时间。
 */
export function resolveAnalysisIdentity(snapshot: AccountSnapshot | null): {
  accountKey: string;
  capturedAt: string;
} {
  if (!snapshot) return { accountKey: 'none', capturedAt: '' };
  return {
    accountKey: resolveCacheAccountKey(snapshot, { anonymousKey: 'name:unknown' }),
    capturedAt: snapshot.captured_at ?? '',
  };
}
