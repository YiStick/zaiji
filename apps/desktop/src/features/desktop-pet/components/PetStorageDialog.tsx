/** @file 本地模型空间管理、自定义存储目录迁移、测试素材导入与下载源配置弹框。 */
import { useState } from 'react';
import { Button, ConfirmDialog, Dialog, NoticeBanner } from '@zaiji/ui';
import { getPetCharacter } from '../model/pet-catalog';
import type { PetDownloadSourceConfig } from '../model/pet-download-source';
import type { InstalledPetModel, PetModelStorageDir } from '../services/pet-model-bridge';
import { formatPetBytes, formatPetSource } from './pet-display-format';
import { PetDownloadSourceForm } from './PetDownloadSourceForm';
import { PetStorageDirSection } from './PetStorageDirSection';
import '../styles/pet-dialogs.css';
import '../styles/pet-storage-dialog.css';

/** PetStorageDialog 的输入与操作契约。 */
interface PetStorageDialogProps {
  readonly installed: readonly InstalledPetModel[];
  readonly totalBytes: number;
  readonly importing: boolean;
  readonly sourceConfig: PetDownloadSourceConfig;
  readonly catalogLoading: boolean;
  readonly storageDir: PetModelStorageDir | null;
  readonly migratingDir: boolean;
  readonly migrationNotice: string | null;
  readonly error: string;
  readonly hasActiveDownloads: boolean;
  readonly onPickStorageDir: () => Promise<void>;
  readonly onResetStorageDir: () => Promise<void>;
  readonly onRemoveModel: (modelId: string) => Promise<boolean>;
  readonly onClearStaging: () => Promise<number | null>;
  readonly onImportDevModels: () => Promise<InstalledPetModel[]>;
  readonly onSaveSource: (next: PetDownloadSourceConfig) => Promise<boolean>;
  readonly onRefreshCatalog: () => Promise<void>;
  readonly onClose: () => void;
}

/**
 * 集中管理本地磁盘中的 3D 模型包、存储目录迁移、缓存清理、测试期导入与 GitHub 源配置。
 * @param props 存储列表、目录状态、统计、配置与维护回调。
 * @returns 存储与下载源弹框。
 */
export function PetStorageDialog({
  installed,
  totalBytes,
  importing,
  sourceConfig,
  catalogLoading,
  storageDir,
  migratingDir,
  migrationNotice,
  error,
  hasActiveDownloads,
  onPickStorageDir,
  onResetStorageDir,
  onRemoveModel,
  onClearStaging,
  onImportDevModels,
  onSaveSource,
  onRefreshCatalog,
  onClose,
}: PetStorageDialogProps) {
  const [feedback, setFeedback] = useState('');
  const [pendingDelete, setPendingDelete] = useState<InstalledPetModel | null>(null);
  const [clearing, setClearing] = useState(false);

  /** 一键导入本机仓库测试素材并汇报数量。@returns 导入任务。 */
  async function handleImportDev(): Promise<void> {
    setFeedback('');
    const list = await onImportDevModels();
    if (list.length > 0) setFeedback(`已导入 ${list.length} 个本地测试 3D 式神模型。`);
  }

  /** 清理未完成下载残留并反馈释放空间；失败时保持错误横幅，绝不伪造 0 字节成功提示。@returns 清理任务。 */
  async function handleClearStaging(): Promise<void> {
    setClearing(true);
    setFeedback('');
    try {
      const freed = await onClearStaging();
      if (freed !== null) {
        setFeedback(
          freed > 0 ? `已清理残留缓存，释放 ${formatPetBytes(freed)}。` : '当前没有残留下载缓存。',
        );
      }
    } finally {
      setClearing(false);
    }
  }

  return (
    <>
      <Dialog
        open
        title="本地空间与下载源"
        size="xl"
        closable={!migratingDir && !importing && !clearing}
        onClose={onClose}
      >
        <PetStorageDirSection
          storageDir={storageDir}
          migratingDir={migratingDir}
          migrationNotice={migrationNotice}
          hasActiveDownloads={hasActiveDownloads}
          busy={importing || clearing}
          onPickStorageDir={onPickStorageDir}
          onResetStorageDir={onResetStorageDir}
        />

        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}

        <div className="pet-storage-summary">
          <strong className="z-num">
            已下载 {installed.length} 个模型 · 共 {formatPetBytes(totalBytes)}
          </strong>
          <div className="pet-storage-actions">
            <Button
              size="sm"
              variant={installed.length === 0 ? 'primary' : 'secondary'}
              disabled={importing || clearing || migratingDir || hasActiveDownloads}
              loading={importing}
              onClick={() => void handleImportDev()}
            >
              {importing ? '正在导入…' : '从本机测试素材导入现有 3 个式神'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={clearing || importing || migratingDir}
              loading={clearing}
              onClick={() => void handleClearStaging()}
            >
              {clearing ? '清理中…' : '清理残留缓存'}
            </Button>
          </div>
        </div>

        {installed.length === 0 ? (
          <p className="pet-dialog-note">
            当前本机尚无已下载的 3D 模型。测试阶段可直接点击上方按钮一键导入现有 3
            个式神，或在下方配置 GitHub 下载源。
          </p>
        ) : (
          <ul className="pet-storage-list" aria-label="已下载模型列表">
            {installed.map((item) => {
              const info = getPetCharacter(item.id);
              return (
                <li key={item.id} className="pet-storage-row">
                  <div className="pet-storage-meta">
                    <strong>
                      {info.hero} · {info.skin}
                    </strong>
                    <span className="z-num">
                      v{item.version} · {formatPetBytes(item.sizeBytes)} ·{' '}
                      {formatPetSource(item.source)}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={migratingDir || importing || clearing}
                    onClick={() => setPendingDelete(item)}
                  >
                    删除
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <PetDownloadSourceForm
          sourceConfig={sourceConfig}
          catalogLoading={catalogLoading}
          onSaveSource={onSaveSource}
          onRefreshCatalog={onRefreshCatalog}
          onFeedback={setFeedback}
        />

        {feedback && <NoticeBanner tone="info">{feedback}</NoticeBanner>}
      </Dialog>

      {pendingDelete && (
        <ConfirmDialog
          open
          title={`删除 ${getPetCharacter(pendingDelete.id).hero} 模型`}
          description="删除后将释放本机磁盘空间；若为当前展示桌崽会自动切换或收起。"
          confirmLabel="确认删除"
          pendingLabel="正在删除…"
          errorMessage="删除本地模型失败，请重试。"
          onClose={() => setPendingDelete(null)}
          onConfirm={() => onRemoveModel(pendingDelete.id)}
        />
      )}
    </>
  );
}
