/** @file 快照 JSON 文件导入面板：拖拽/选择 .json 文件、异步校验预览与确认落库。 */
import { useState } from 'react';
import { EIGHT_SYNC_SCOPES, type SyncScopeId } from '@zaiji/game-assets';
import { Badge, Button, FileDropzone, NoticeBanner } from '@zaiji/ui';
import {
  migrateSnapshotPayload,
  type MigratedSnapshotEnvelope,
} from '../../../shared/adapters/snapshot-v1-migrator';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import {
  formatSnapshotByteSize,
  summarizeImportedPayload,
  type ImportedSnapshotSummary,
} from '../model/snapshot-json-summary';
import { formatSnapshotBridgeError } from '../services/snapshot-export-bridge';
import { SnapshotSummaryStats } from './SnapshotSummaryStats';

/** SnapshotImportPane 组件属性。 */
export interface SnapshotImportPaneProps {
  /** 用户确认导入后将迁移通过的快照落库。 */
  readonly onImportSnapshot: (snapshot: AccountSnapshot) => Promise<void> | void;
}

/** 校验通过待确认导入的本地文件载荷。 */
interface PendingImportFile {
  readonly fileName: string;
  readonly fileSize: number;
  readonly envelope: MigratedSnapshotEnvelope;
  readonly summary: ImportedSnapshotSummary;
}

/** 单次允许解析的快照 JSON 文件体积上限（32 MiB），阻断超大畸形文件耗尽前端内存。 */
export const MAX_SNAPSHOT_IMPORT_BYTES = 32 * 1024 * 1024;

/** 8 域编号到中文标签的快速索引。 */
const SCOPE_LABEL_MAP: Readonly<Record<SyncScopeId, string>> = Object.fromEntries(
  EIGHT_SYNC_SCOPES.map((item) => [item.id, item.label]),
) as Record<SyncScopeId, string>;

/**
 * 渲染快照 `.json` 文件选择/拖拽导入面板，解析后展示轻量摘要卡，确认后落库。
 * @param props 导入落库回调。
 * @returns 文件导入区域与摘要预览卡片。
 */
export function SnapshotImportPane({ onImportSnapshot }: SnapshotImportPaneProps) {
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pending, setPending] = useState<PendingImportFile | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  async function handleSelectFiles(files: readonly File[]): Promise<void> {
    const file = files[0];
    if (!file) return;
    setError('');
    setFeedback('');
    setPending(null);
    if (file.size > MAX_SNAPSHOT_IMPORT_BYTES) {
      setError('快照文件体积超出 32 MB 安全上限，已拒绝解析。');
      return;
    }
    setParsing(true);
    try {
      const content = await file.text();
      const raw: unknown = JSON.parse(content);
      const envelope = migrateSnapshotPayload(raw);
      const summary = summarizeImportedPayload(envelope);
      setPending({
        fileName: file.name,
        fileSize: file.size,
        envelope,
        summary,
      });
    } catch (reason: unknown) {
      setError(formatSnapshotBridgeError(reason));
    } finally {
      setParsing(false);
    }
  }

  async function handleConfirmImport(): Promise<void> {
    if (!pending) return;
    setError('');
    setFeedback('');
    setImporting(true);
    try {
      await onImportSnapshot(pending.envelope.snapshot as AccountSnapshot);
      const { sourceVersion, scopeCount, roleName } = pending.summary;
      setFeedback(
        `已成功导入「${roleName}」快照（兼容版本 v${sourceVersion} · 覆盖 ${scopeCount} 个数据域）。`,
      );
      setPending(null);
    } catch (reason: unknown) {
      setError(formatSnapshotBridgeError(reason));
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="snapshot-pane">
      <FileDropzone
        accept=".json,application/json"
        disabled={parsing || importing}
        title={
          parsing ? '正在解析并校验快照文件…' : '拖拽快照 .json 文件到此处，或点击选择本地文件'
        }
        hint="支持崽记 v1 原始快照与 v2 分域快照 JSON 文件，无需粘贴大段文本"
        onFiles={(files) => void handleSelectFiles(files)}
      />

      {pending && (
        <div className="snapshot-summary-card" aria-label="待导入快照预览">
          <div className="snapshot-summary-head">
            <div className="snapshot-summary-title">
              <span>{pending.summary.roleName}</span>
              <Badge tone="brand">兼容 v{pending.summary.sourceVersion}</Badge>
              <Badge tone="neutral">
                {pending.fileName} · {formatSnapshotByteSize(pending.fileSize)}
              </Badge>
            </div>
            <span className="snapshot-summary-time">采集时间：{pending.summary.capturedAt}</span>
          </div>

          <SnapshotSummaryStats
            summary={pending.summary}
            extraStat={{ label: '覆盖数据域', value: `${pending.summary.scopeCount} 域` }}
          />

          <div className="snapshot-scope-chips" aria-label="包含的数据域">
            {pending.summary.scopes.map((scope) => (
              <Badge key={scope} tone="neutral">
                {SCOPE_LABEL_MAP[scope] ?? scope}
              </Badge>
            ))}
          </div>

          <div className="snapshot-actions-bar">
            <Button
              size="sm"
              variant="primary"
              loading={importing}
              disabled={importing}
              onClick={() => void handleConfirmImport()}
            >
              确认导入
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={importing}
              onClick={() => {
                setPending(null);
                setError('');
              }}
            >
              重新选择
            </Button>
          </div>
        </div>
      )}

      {feedback && <NoticeBanner tone="success">{feedback}</NoticeBanner>}
      {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
    </div>
  );
}
