/** @file 进程认领目标窗口解析与已恢复窗口同步至当前多开方案的纯逻辑辅助。 */
import type { ClaimRequest, ClaimedProcess, OrphanAccountProfile } from '../model/recovery-types';
import type { WindowProfile } from '../model/window-types';
import { updateActivePreset } from './preset-store';
import { createWindowProfile } from './window-config';

/** 将已接管或重挂成功的运行中窗口同步回当前多开方案，使状态轮询立即反映运行态。
 * @param items 需确保存在的窗口标识与可选绑定账号列表。
 * @returns 无返回值。
 */
export function ensureRecoveredWindowProfiles(
  items: ReadonlyArray<{ readonly windowId: string; readonly accountId?: string | null }>,
): void {
  if (items.length === 0) return;
  updateActivePreset((preset) => {
    const next = [...preset.profiles];
    let changed = false;
    for (const item of items) {
      const existingIndex = next.findIndex((profile) => profile.id === item.windowId);
      if (existingIndex >= 0) {
        const existing = next[existingIndex];
        if (item.accountId && !existing.accountId) {
          next[existingIndex] = { ...existing, accountId: item.accountId };
          changed = true;
        }
      } else if (next.length < 50) {
        next.push({
          ...createWindowProfile(),
          id: item.windowId,
          accountId: item.accountId ?? undefined,
        });
        changed = true;
      }
    }
    return changed ? { ...preset, profiles: next } : preset;
  });
}

/** 为候选运行中进程批量生成确定性认领请求，过滤专用扫码绑定窗且不复用冲突窗口 ID。
 * @param items 扫描到的候选进程集合。
 * @param profiles 现有窗口配置。
 * @returns 可直接提交后端 `claim_processes` 的请求清单。
 */
export function buildClaimRequests(
  items: readonly ClaimedProcess[],
  profiles: readonly WindowProfile[],
): ClaimRequest[] {
  const usedIds = new Set<string>();
  return items
    .filter((item) => item.mode !== 'binding')
    .map((item) => {
      let windowId: string;
      if (item.confidence === 'full_deterministic' && item.process.window_id.length > 0) {
        windowId = item.process.window_id;
      } else {
        const matched = item.account_id
          ? profiles.find(
              (profile) => profile.accountId === item.account_id && !usedIds.has(profile.id),
            )
          : undefined;
        windowId = matched ? matched.id : crypto.randomUUID();
      }
      usedIds.add(windowId);
      return { pid: item.process.pid, window_id: windowId };
    });
}

/** 为待重挂孤儿账号解析可选窗口标识：仅在存在运行中进程时提供，未运行时返回 null。
 * @param orphan 孤儿账号只读诊断条目。
 * @param profiles 现有窗口配置。
 * @returns 目标窗口 UUID 或 null。
 */
export function resolveOrphanWindowId(
  orphan: OrphanAccountProfile,
  profiles: readonly WindowProfile[],
): string | null {
  if (!orphan.running_process) return null;
  if (orphan.running_process.window_id.length > 0) return orphan.running_process.window_id;
  const matched = profiles.find((profile) => profile.accountId === orphan.account_id);
  return matched ? matched.id : crypto.randomUUID();
}
