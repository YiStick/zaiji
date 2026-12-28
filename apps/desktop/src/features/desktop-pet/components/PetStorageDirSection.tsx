/** @file 本地模型存储目录展示与自动迁移操作区块，支持自定义目录切换与恢复默认。 */
import { Button } from '@zaiji/ui';
import type { PetModelStorageDir } from '../services/pet-model-bridge';

/** PetStorageDirSection 的输入与操作契约。 */
interface PetStorageDirSectionProps {
  /** 当前模型存储目录信息，非桌面端或加载前为 null。 */
  readonly storageDir: PetModelStorageDir | null;
  /** 是否正在执行跨目录数据迁移。 */
  readonly migratingDir: boolean;
  /** 最近一次迁移或目录切换的结果提示。 */
  readonly migrationNotice: string | null;
  /** 是否存在进行中的模型下载任务；为真时禁止变更目录。 */
  readonly hasActiveDownloads: boolean;
  /** 是否正处于本地导入或缓存清理等互斥任务中。 */
  readonly busy?: boolean;
  /** 选择新目录并自动迁移现有模型。 */
  readonly onPickStorageDir: () => Promise<void>;
  /** 恢复默认存储目录并自动迁回现有模型。 */
  readonly onResetStorageDir: () => Promise<void>;
}

/**
 * 展示模型本地存储路径、默认/自定义徽标及目录变更自动迁移操作。
 * @param props 目录状态、迁移锁与操作回调。
 * @returns 存储目录配置区块。
 */
export function PetStorageDirSection({
  storageDir,
  migratingDir,
  migrationNotice,
  hasActiveDownloads,
  busy = false,
  onPickStorageDir,
  onResetStorageDir,
}: PetStorageDirSectionProps) {
  /** disableActions 在无目录信息、迁移/导入/清理互斥态或有活跃下载时锁定目录变更按钮。 */
  const disableActions = !storageDir || migratingDir || hasActiveDownloads || busy;

  return (
    <section className="pet-storage-dir" aria-label="模型存储目录">
      <div className="pet-storage-dir-head">
        <h3>模型存储目录</h3>
        {storageDir && (
          <span
            className={`pet-storage-dir-badge${storageDir.isCustom ? ' pet-storage-dir-badge--custom' : ''}`}
          >
            {storageDir.isCustom ? '自定义目录' : '默认目录'}
          </span>
        )}
      </div>

      <p className="pet-storage-dir-path" title={storageDir?.currentDir}>
        {storageDir ? storageDir.currentDir : '仅桌面客户端支持自定义本地存储目录'}
      </p>

      <div className="pet-storage-actions">
        <Button
          size="sm"
          variant="secondary"
          disabled={disableActions}
          loading={migratingDir}
          onClick={() => void onPickStorageDir()}
        >
          {migratingDir ? '正在迁移…' : '更改目录并自动迁移'}
        </Button>
        {storageDir?.isCustom && (
          <Button
            size="sm"
            variant="secondary"
            disabled={disableActions}
            onClick={() => void onResetStorageDir()}
          >
            恢复默认目录
          </Button>
        )}
      </div>

      <p className="pet-dialog-note">
        {hasActiveDownloads
          ? '当前存在进行中的下载任务，请先等待完成或取消下载后再更改存储目录。'
          : '切换目录后会自动将已下载的 3D 模型迁移至新位置，无需重新下载。'}
      </p>

      {migrationNotice && (
        <p role="status" className="pet-storage-dir-notice">
          {migrationNotice}
        </p>
      )}
    </section>
  );
}
