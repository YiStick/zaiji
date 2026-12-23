/** @file 管理多开冷启动恢复摘要、按需确定性进程认领与孤儿账号目录治理操作。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { setConfigLossGuard } from '../../../shared/preferences/client-settings';
import {
  hasRecoveryAttention,
  parseRecoverySummary,
  type ClaimScanReport,
  type ClaimedProcess,
  type ClaimedWindow,
  type OrphanAccountProfile,
  type ReattachResult,
  type RecoverySummary,
} from '../model/recovery-types';
import type { WindowProfile } from '../model/window-types';
import {
  buildClaimRequests,
  ensureRecoveredWindowProfiles,
  resolveOrphanWindowId,
} from '../services/recovery-actions';

/** Hook 输入参数：当前游戏目录、窗口卡片清单与外部档案刷新回调。 */
interface UseMultiRecoveryOptions {
  /** 当前保存的游戏安装根目录，用于按需扫描与孤儿壳层修复。 */
  readonly gameRoot: string;
  /** 当前活动方案中的窗口配置清单。 */
  readonly profiles: readonly WindowProfile[];
  /** 认领或重挂成功后刷新账号档案列表。 */
  readonly onRefreshAccounts: () => Promise<void>;
}

/** 管理恢复横幅状态与恢复治理弹窗内的扫描、认领、重挂、安全清理动作。
 * @param options 游戏目录、窗口配置及刷新回调。
 * @returns 恢复诊断数据与交互操作集合。
 */
export function useMultiRecovery({
  gameRoot,
  profiles,
  onRefreshAccounts,
}: UseMultiRecoveryOptions) {
  const [summary, setSummary] = useState<RecoverySummary | null>(null);
  const [scanReport, setScanReport] = useState<ClaimScanReport | null>(null);
  const [orphans, setOrphans] = useState<OrphanAccountProfile[]>([]);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void invoke<unknown>('get_recovery_summary')
      .then((raw) => {
        if (!mounted.current) return;
        const parsed = parseRecoverySummary(raw);
        if (parsed) {
          setSummary(parsed);
          setConfigLossGuard(parsed.config_loss_guard);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, []);

  /** 按需执行确定性进程扫描与孤儿目录诊断，不在常规轮询中自动调用。 */
  const refreshDetails = useCallback(async (): Promise<void> => {
    setBusyKey('scan');
    setError('');
    try {
      const knownGameRoots = gameRoot.trim() ? [gameRoot.trim()] : [];
      const [report, orphanList] = await Promise.all([
        invoke<ClaimScanReport>('scan_claimable_processes', { knownGameRoots }),
        invoke<OrphanAccountProfile[]>('list_orphan_accounts'),
      ]);
      if (!mounted.current) return;
      setScanReport(report);
      setOrphans(orphanList);
    } catch (reason) {
      if (mounted.current) setError(`扫描恢复状态失败：${String(reason)}`);
    } finally {
      if (mounted.current) setBusyKey('');
    }
  }, [gameRoot]);

  /** 认领指定的一组非绑定候选运行中游戏进程，并刷新账号与窗口状态。 */
  const claimItems = useCallback(
    async (items: readonly ClaimedProcess[], actionKey: string): Promise<boolean> => {
      const requests = buildClaimRequests(items, profiles);
      if (requests.length === 0) return false;
      setBusyKey(actionKey);
      setError('');
      setFeedback('');
      try {
        const claimed = await invoke<ClaimedWindow[]>('claim_processes', { requests });
        ensureRecoveredWindowProfiles(
          claimed.map((entry) => ({ windowId: entry.window_id, accountId: entry.account_id })),
        );
        await onRefreshAccounts();
        await refreshDetails();
        if (mounted.current) setFeedback(`已成功认领 ${claimed.length} 个运行中游戏进程。`);
        return true;
      } catch (reason) {
        if (mounted.current) setError(`认领进程失败：${String(reason)}`);
        return false;
      } finally {
        if (mounted.current) setBusyKey('');
      }
    },
    [onRefreshAccounts, profiles, refreshDetails],
  );

  /** 一键将孤儿账号目录重挂回正式档案，按需修复壳层并同步接管运行中进程。 */
  const reattachOrphan = useCallback(
    async (orphan: OrphanAccountProfile): Promise<boolean> => {
      setBusyKey(`reattach:${orphan.account_id}`);
      setError('');
      setFeedback('');
      try {
        const windowId = resolveOrphanWindowId(orphan, profiles);
        const result = await invoke<ReattachResult>('reattach_orphan_account', {
          accountId: orphan.account_id,
          label: null,
          gameRoot: gameRoot.trim() || null,
          windowId,
        });
        if (result.window_id) {
          ensureRecoveredWindowProfiles([
            { windowId: result.window_id, accountId: result.account_id },
          ]);
        }
        await onRefreshAccounts();
        await refreshDetails();
        if (mounted.current) {
          setFeedback(
            result.running_pid !== null
              ? `已重挂账号并接管运行中进程（PID ${result.running_pid}）。`
              : '已将孤儿账号目录重挂回正式账号列表。',
          );
        }
        return true;
      } catch (reason) {
        if (mounted.current) setError(`重挂孤儿账号失败：${String(reason)}`);
        return false;
      } finally {
        if (mounted.current) setBusyKey('');
      }
    },
    [gameRoot, onRefreshAccounts, profiles, refreshDetails],
  );

  /** 二次确认后安全清理未运行的孤儿账号目录（仅摘联接外壳，不穿透外部目标）。 */
  const purgeOrphan = useCallback(
    async (accountId: string): Promise<boolean> => {
      setBusyKey(`purge:${accountId}`);
      setError('');
      setFeedback('');
      try {
        await invoke<void>('purge_orphan_account', { accountId });
        await onRefreshAccounts();
        await refreshDetails();
        if (mounted.current) setFeedback('已安全清理该未运行孤儿账号目录。');
        return true;
      } catch (reason) {
        if (mounted.current) setError(`清理孤儿目录失败：${String(reason)}`);
        return false;
      } finally {
        if (mounted.current) setBusyKey('');
      }
    },
    [onRefreshAccounts, refreshDetails],
  );

  return {
    summary,
    hasAttention: hasRecoveryAttention(summary),
    scanReport,
    orphans,
    busyKey,
    error,
    feedback,
    refreshDetails,
    claimItems,
    reattachOrphan,
    purgeOrphan,
  };
}
