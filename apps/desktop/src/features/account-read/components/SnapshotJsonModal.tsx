/** @file 角色快照分域 JSON 文件导出与 v1/v2 安全文件导入弹框（彻底消除大文本渲染卡顿）。 */
import { useState } from 'react';
import type { SyncScopeId } from '@zaiji/game-assets';
import { Button, Dialog } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { SnapshotExportPane } from './SnapshotExportPane';
import { SnapshotImportPane } from './SnapshotImportPane';
import '../styles/snapshot-json-modal.css';

export { buildScopedSnapshotExportJson } from '../model/snapshot-json-summary';

/** SnapshotJsonModal 组件属性。 */
export interface SnapshotJsonModalProps {
  /** 是否打开弹框。 */
  readonly open: boolean;
  /** 关闭弹框回调。 */
  readonly onClose: () => void;
  /** 当前角色快照；为空时仅允许导入文件。 */
  readonly activeSnapshot: AccountSnapshot | null;
  /** 默认勾选导出的数据域列表。 */
  readonly defaultScopes: readonly SyncScopeId[];
  /** 校验通过并确认导入后的持久化回调。 */
  readonly onImportSnapshot: (snapshot: AccountSnapshot) => Promise<void> | void;
}

/**
 * 渲染整份/分域快照 JSON 文件导出与 v1/v2 文件安全导入模态弹框。
 * @param props 开关、当前快照、默认域与导入回调。
 * @returns 零大文本框卡顿的文件导入导出弹框。
 */
export function SnapshotJsonModal({
  open,
  onClose,
  activeSnapshot,
  defaultScopes,
  onImportSnapshot,
}: SnapshotJsonModalProps) {
  const [mode, setMode] = useState<'export' | 'import'>(activeSnapshot ? 'export' : 'import');

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="角色快照 JSON 导入与分域导出">
      <div className="snapshot-modal-body">
        <div className="snapshot-modal-tabs">
          <Button
            size="sm"
            variant={mode === 'export' ? 'primary' : 'secondary'}
            disabled={!activeSnapshot}
            onClick={() => setMode('export')}
          >
            导出当前快照
          </Button>
          <Button
            size="sm"
            variant={mode === 'import' ? 'primary' : 'secondary'}
            onClick={() => setMode('import')}
          >
            导入快照 JSON
          </Button>
        </div>

        {mode === 'export' && activeSnapshot ? (
          <SnapshotExportPane activeSnapshot={activeSnapshot} defaultScopes={defaultScopes} />
        ) : (
          <SnapshotImportPane onImportSnapshot={onImportSnapshot} />
        )}
      </div>
    </Dialog>
  );
}
