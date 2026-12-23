/** @file 数据档案 2.0 扩展工具栏：集成 8 域局部刷新、多账号横向对比与快照 JSON 导入导出。 */
import { useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { SyncScopeId } from '@zaiji/game-assets';
import { MultiAccountCompareDialog, ScopedSyncControl } from '@zaiji/game-assets';
import { Button, NoticeBanner } from '@zaiji/ui';
import {
  mergeScopedPlayerSnapshot,
  updateSyncQueueState,
  useSyncQueueStore,
} from '../../../shared/stores/sync-queue-store';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { buildAccountCompareModel } from '../model/account-compare-model';
import type { AccountReadState } from '../overview';
import { SnapshotJsonModal } from './SnapshotJsonModal';

/** AccountArchive20Toolbar 组件属性。 */
export interface AccountArchive20ToolbarProps {
  readonly account: AccountReadState;
  readonly snapshots: Record<string, AccountSnapshot>;
  readonly onDetectClients: () => void;
}

/** 渲染数据档案 8 域增量同步控制条、多账号横向对比与快照 JSON 工具。 */
export function AccountArchive20Toolbar({
  account,
  snapshots,
  onDetectClients,
}: AccountArchive20ToolbarProps) {
  const syncQueue = useSyncQueueStore();
  const [showScopedPanel, setShowScopedPanel] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');

  const activeSnapshot =
    account.activePid != null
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
    setSyncNotice('');
    const hasTauri = typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
    if (account.activePid == null || account.activePid <= 0 || !hasTauri) {
      onDetectClients();
      return;
    }
    updateSyncQueueState({ status: 'syncing', errorMessage: null });
    try {
      const partial = await invoke<AccountSnapshot>('read_live_player', {
        pid: account.activePid,
        scopes,
      });
      const merged = activeSnapshot
        ? (mergeScopedPlayerSnapshot(
            activeSnapshot as Record<string, unknown>,
            partial as Record<string, unknown>,
            scopes,
          ) as AccountSnapshot)
        : partial;
      await account.archive.save(merged);
      account.selectHistory(account.activePid, merged);
      updateSyncQueueState({ status: 'idle', lastSyncedAt: new Date().toISOString() });
      setSyncNotice(`已完成 ${scopes.length} 个数据域局部增量同步。`);
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason);
      updateSyncQueueState({ status: 'error', errorMessage: msg });
      setSyncNotice(msg);
    }
  }

  async function handleImportSnapshot(imported: AccountSnapshot): Promise<void> {
    const pid = account.activePid ?? 90001;
    await account.archive.save(imported);
    account.selectHistory(pid, imported);
  }

  return (
    <div className="archive-20-toolbar">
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
