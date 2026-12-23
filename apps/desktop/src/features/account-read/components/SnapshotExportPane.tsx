/** @file 快照分域 JSON 文件导出面板：O(1) 轻量摘要、目录选择与按需异步写盘。 */
import { useMemo, useState } from 'react';
import { EIGHT_SYNC_SCOPES, type SyncScopeId } from '@zaiji/game-assets';
import { Badge, Button, Checkbox, DirectoryPicker, NoticeBanner } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { useSnapshotExportDir } from '../hooks/useSnapshotExportDir';
import {
  buildScopedSnapshotExportJson,
  buildSnapshotExportSummary,
} from '../model/snapshot-json-summary';
import {
  buildSnapshotExportFileName,
  formatSnapshotBridgeError,
  revealExportedSnapshot,
  saveSnapshotExportJson,
  triggerWebSnapshotDownload,
  type SnapshotExportResult,
  type WebSnapshotDownloadResult,
} from '../services/snapshot-export-bridge';
import { SnapshotExportResultBox } from './SnapshotExportResultBox';
import { SnapshotSummaryStats } from './SnapshotSummaryStats';

/** SnapshotExportPane 组件属性。 */
export interface SnapshotExportPaneProps {
  /** 当前选中的账号快照。 */
  readonly activeSnapshot: AccountSnapshot;
  /** 默认勾选的数据域列表。 */
  readonly defaultScopes: readonly SyncScopeId[];
}

/** 全部 8 个数据域的完整清单。 */
const ALL_SCOPE_IDS: readonly SyncScopeId[] = EIGHT_SYNC_SCOPES.map((item) => item.id);

/**
 * 渲染快照分域导出面板，避免渲染巨量 JSON 文本，点击导出时才按需序列化落盘。
 * @param props 当前快照与默认导出域。
 * @returns 导出配置与结果反馈区域。
 */
export function SnapshotExportPane({ activeSnapshot, defaultScopes }: SnapshotExportPaneProps) {
  const { desktop, exportDir, dirBusy, dirError, pickDir, resetDir } = useSnapshotExportDir();
  const [exportScopes, setExportScopes] = useState<readonly SyncScopeId[]>(defaultScopes);
  const [exporting, setExporting] = useState(false);
  const [savedResult, setSavedResult] = useState<SnapshotExportResult | null>(null);
  const [webSaved, setWebSaved] = useState<WebSnapshotDownloadResult | null>(null);
  const [actionError, setActionError] = useState('');

  /** O(1) 摘要仅读取顶层字段与数组长度，切换勾选零卡顿。 */
  const summary = useMemo(
    () => buildSnapshotExportSummary(activeSnapshot, exportScopes),
    [activeSnapshot, exportScopes],
  );
  const scopeSet = useMemo(() => new Set<SyncScopeId>(exportScopes), [exportScopes]);
  const error = actionError || dirError;

  function toggleScope(scope: SyncScopeId): void {
    setExportScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    );
  }

  async function handleExportFile(): Promise<void> {
    if (exportScopes.length === 0) return;
    setActionError('');
    setSavedResult(null);
    setWebSaved(null);
    setExporting(true);
    try {
      const fileName = buildSnapshotExportFileName(activeSnapshot, exportScopes);
      const content = buildScopedSnapshotExportJson(activeSnapshot, exportScopes);
      if (desktop) {
        setSavedResult(await saveSnapshotExportJson(fileName, content, exportDir?.path));
      } else {
        setWebSaved(triggerWebSnapshotDownload(fileName, content));
      }
    } catch (reason: unknown) {
      setActionError(formatSnapshotBridgeError(reason));
    } finally {
      setExporting(false);
    }
  }

  async function handleRevealFile(path: string): Promise<void> {
    setActionError('');
    try {
      await revealExportedSnapshot(path);
    } catch (reason: unknown) {
      setActionError(formatSnapshotBridgeError(reason));
    }
  }

  return (
    <div className="snapshot-pane">
      <div className="snapshot-summary-card" aria-label="当前快照导出摘要">
        <div className="snapshot-summary-head">
          <div className="snapshot-summary-title">
            <span>{summary.roleName}</span>
            <Badge tone="brand">已选 {summary.scopeCount} / 8 域</Badge>
          </div>
          <span className="snapshot-summary-time">采集时间：{summary.capturedAt}</span>
        </div>
        <SnapshotSummaryStats summary={summary} includedScopes={scopeSet} />
      </div>

      <div className="snapshot-section">
        <div className="snapshot-section-head">
          <span className="snapshot-section-label">选择导出数据域</span>
          <div className="snapshot-section-actions">
            <Button
              size="xs"
              variant="ghost"
              disabled={exporting || exportScopes.length === ALL_SCOPE_IDS.length}
              onClick={() => setExportScopes(ALL_SCOPE_IDS)}
            >
              全选 8 域
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={exporting || exportScopes.length === 0}
              onClick={() => setExportScopes([])}
            >
              清空
            </Button>
          </div>
        </div>
        <div className="snapshot-scopes-grid">
          {EIGHT_SYNC_SCOPES.map((item) => (
            <Checkbox
              key={item.id}
              checked={scopeSet.has(item.id)}
              disabled={exporting}
              onChange={() => toggleScope(item.id)}
              label={item.label}
            />
          ))}
        </div>
      </div>

      <div className="snapshot-section">
        <div className="snapshot-section-head">
          <span className="snapshot-section-label">导出目录</span>
          {desktop && exportDir && (
            <Badge tone={exportDir.isCustom ? 'brand' : 'neutral'}>
              {exportDir.isCustom ? '自定义目录' : '默认目录'}
            </Badge>
          )}
        </div>
        {desktop ? (
          <div className="snapshot-dir-row">
            <div className="snapshot-dir-picker">
              <DirectoryPicker
                value={exportDir?.path ?? ''}
                placeholder="正在读取默认导出目录…"
                disabled={dirBusy || exporting}
                onPick={() => void pickDir()}
              />
            </div>
            {exportDir?.isCustom && (
              <Button
                size="sm"
                variant="ghost"
                disabled={dirBusy || exporting}
                onClick={() => void resetDir()}
              >
                恢复默认
              </Button>
            )}
          </div>
        ) : (
          <NoticeBanner tone="info">
            当前为网页环境，导出的 JSON 文件将直接保存至浏览器默认下载目录。
          </NoticeBanner>
        )}
      </div>

      <div className="snapshot-actions-bar">
        <Button
          size="sm"
          variant="primary"
          loading={exporting}
          disabled={exporting || exportScopes.length === 0}
          onClick={() => void handleExportFile()}
        >
          导出 JSON 文件
        </Button>
      </div>

      <SnapshotExportResultBox
        savedResult={savedResult}
        webSaved={webSaved}
        onRevealFile={(path) => void handleRevealFile(path)}
      />

      {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
    </div>
  );
}
