/** @file 数据档案 2.0 扩展工具栏：集成坏档隔离告警、8 域局部刷新、多账号横向对比与快照 JSON 导入导出。 */
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  EIGHT_SYNC_SCOPES,
  MultiAccountCompareDialog,
  ScopedSyncControl,
  type SyncScopeId,
} from '@zaiji/game-assets';
import { Button, NoticeBanner } from '@zaiji/ui';
import {
  mergeScopedPlayerSnapshot,
  updateSyncQueueState,
  useSyncQueueStore,
} from '../../../shared/stores/sync-queue-store';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { buildAccountCompareModel } from '../model/account-compare-model';
import { accountKey } from '../model/archive-model';
import type { AccountReadState } from '../overview';
import {
  downloadCorruptedArchivesBackup,
  getCorruptedArchives,
  subscribeCorruptedArchives,
} from '../services/archive-store';
import { SnapshotJsonModal } from './SnapshotJsonModal';

/** AccountArchive20Toolbar 组件属性。 */
export interface AccountArchive20ToolbarProps {
  readonly account: AccountReadState;
  readonly snapshots: Record<string, AccountSnapshot>;
  readonly onDetectClients: () => void;
}

/** 渲染数据档案 8 域增量同步控制条、坏档隔离诊断横幅、多账号横向对比与快照 JSON 工具。 */
export function AccountArchive20Toolbar({
  account,
  snapshots,
  onDetectClients,
}: AccountArchive20ToolbarProps) {
  const syncQueue = useSyncQueueStore();
  const corrupted = useSyncExternalStore(
    subscribeCorruptedArchives,
    getCorruptedArchives,
    () => [],
  );
  const [showScopedPanel, setShowScopedPanel] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const syncingRef = useRef(false);
  const latestRef = useRef({ account, snapshots });
  latestRef.current = { account, snapshots };

  const activeSnapshot =
    account.activePid != null && account.historyView?.pid === account.activePid
      ? account.data
      : account.activePid != null
        ? (snapshots[String(account.activePid)] ?? account.data)
        : account.data;
  const compareModel = useMemo(() => buildAccountCompareModel(snapshots), [snapshots]);

  function handleToggleScope(scope: SyncScopeId): void {
    const next = syncQueue.activeScopes.includes(scope)
      ? syncQueue.activeScopes.filter((item) => item !== scope)
      : [...syncQueue.activeScopes, scope];
    updateSyncQueueState({ activeScopes: next });
  }

  async function handleScopedSync(scopes: readonly SyncScopeId[]): Promise<void> {
    if (syncingRef.current || scopes.length === 0) return;
    setSyncNotice('');
    const targetPid = account.activePid;
    const hasTauri = typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
    if (targetPid == null || targetPid <= 0 || !hasTauri) {
      onDetectClients();
      return;
    }
    const baseSnapshot = snapshots[String(targetPid)] ?? activeSnapshot ?? null;
    const prevKey = baseSnapshot ? accountKey(baseSnapshot) : null;
    syncingRef.current = true;
    updateSyncQueueState({ status: 'syncing', errorMessage: null });
    try {
      const partial = await invoke<AccountSnapshot>('read_live_player', { pid: targetPid, scopes });
      const curAccount = latestRef.current.account;
      const latestBase = latestRef.current.snapshots[String(targetPid)] ?? baseSnapshot;
      const latestKey = latestBase ? accountKey(latestBase) : prevKey;
      const incomingKey = accountKey(partial);
      if (
        latestKey &&
        (!incomingKey || incomingKey !== latestKey) &&
        new Set(scopes).size < EIGHT_SYNC_SCOPES.length
      ) {
        throw new Error(
          '检测到目标游戏窗口已切换或退出当前角色，请先执行一次完整读取以防混入数据。',
        );
      }
      const merged = latestBase
        ? (mergeScopedPlayerSnapshot(
            latestBase as Record<string, unknown>,
            partial as Record<string, unknown>,
            scopes,
          ) as AccountSnapshot)
        : partial;
      curAccount.storeSnapshot(targetPid, merged, true);
      if (curAccount.activePid === targetPid && curAccount.historyView?.pid === targetPid) {
        curAccount.selectLatest(targetPid);
      }
      updateSyncQueueState({ status: 'idle', lastSyncedAt: new Date().toISOString() });
      setSyncNotice(`已完成 ${scopes.length} 个数据域局部增量同步。`);
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason);
      updateSyncQueueState({ status: 'error', errorMessage: msg });
      setSyncNotice(msg);
    } finally {
      syncingRef.current = false;
    }
  }

  async function handleImportSnapshot(imported: AccountSnapshot): Promise<void> {
    const importedKey = accountKey(imported);
    if (!importedKey) throw new Error('导入快照缺少有效的区服或角色编号，无法归档。');
    const saved = await account.archive.save(imported);
    if (!saved) {
      throw new Error(
        account.archive.error || '写入本地档案数据库（IndexedDB）失败，请检查磁盘空间或存储权限。',
      );
    }
    const curAccount = latestRef.current.account;
    const curSnapshots = latestRef.current.snapshots;
    const matched = Object.entries(curSnapshots).find(
      ([, snap]) => accountKey(snap) === importedKey,
    );
    if (matched) {
      const matchedPid = Number(matched[0]);
      curAccount.storeSnapshot(matchedPid, imported, false);
      curAccount.selectAccount(matchedPid);
      return;
    }
    const pidNums = Object.keys(curSnapshots).map(Number).filter(Number.isFinite);
    const nextOfflinePid = Math.min(0, ...pidNums) - 1;
    curAccount.storeSnapshot(nextOfflinePid, imported, false);
    curAccount.selectAccount(nextOfflinePid);
  }

  return (
    <div className="archive-20-toolbar">
      {corrupted.length > 0 && (
        <NoticeBanner tone="warning">
          检测到 {corrupted.length}{' '}
          条本地历史档案结构异常，已原位保留在本地存储并安全隔离（未删除原记录）。{' '}
          <Button size="xs" variant="secondary" onClick={downloadCorruptedArchivesBackup}>
            导出原始损坏 JSON 备份
          </Button>
        </NoticeBanner>
      )}
      <div className="archive-20-actions">
        <Button
          size="sm"
          variant={showScopedPanel ? 'primary' : 'secondary'}
          onClick={() => setShowScopedPanel((prev) => !prev)}
        >
          8 域局部刷新
        </Button>
        {compareModel.accounts.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setCompareOpen(true)}>
            多账号对比 ({compareModel.accounts.length})
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => setJsonOpen(true)}>
          快照导入 / 导出
        </Button>
      </div>
      {showScopedPanel && (
        <ScopedSyncControl
          selectedScopes={syncQueue.activeScopes}
          onToggleScope={handleToggleScope}
          onTriggerSync={(scopes) => void handleScopedSync(scopes)}
          syncing={syncQueue.status === 'syncing' || account.busy}
          lastUpdatedText={activeSnapshot?.captured_at ?? syncQueue.lastSyncedAt ?? undefined}
        />
      )}
      {syncNotice && <NoticeBanner tone="info">{syncNotice}</NoticeBanner>}
      <MultiAccountCompareDialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        accounts={compareModel.accounts}
        rows={compareModel.rows}
      />
      {jsonOpen && (
        <SnapshotJsonModal
          open={jsonOpen}
          onClose={() => setJsonOpen(false)}
          activeSnapshot={activeSnapshot ?? null}
          defaultScopes={syncQueue.activeScopes}
          onImportSnapshot={handleImportSnapshot}
        />
      )}
    </div>
  );
}
