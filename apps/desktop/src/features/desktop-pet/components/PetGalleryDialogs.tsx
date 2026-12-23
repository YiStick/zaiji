/** @file 桌崽页面三类模态弹框集合：式神 3D 详情、右键菜单设置与本地空间管理。 */
import type { usePetModels } from '../hooks/usePetModels';
import type { PetCharacterId } from '../model/pet-catalog';
import type { PetRenderPrecision } from '../model/pet-render-precision';
import type { PetShikigamiEntry } from '../model/pet-shikigami-catalog';
import { PetDetailDialog } from './PetDetailDialog';
import { PetMenuSettingsDialog } from './PetMenuSettingsDialog';
import { PetPositionDialog } from './PetPositionDialog';
import { PetStorageDialog } from './PetStorageDialog';

/** PetGalleryDialogs 的输入与回调契约。 */
interface PetGalleryDialogsProps {
  readonly detailEntry: PetShikigamiEntry | undefined;
  readonly menuOpen: boolean;
  readonly positionOpen: boolean;
  readonly storageOpen: boolean;
  readonly activeId: PetCharacterId | null;
  readonly petEnabled: boolean;
  readonly switching: boolean;
  readonly renderPrecision?: PetRenderPrecision;
  readonly models: ReturnType<typeof usePetModels>;
  readonly onSelectCharacter: (id: PetCharacterId) => Promise<void>;
  readonly onRemoveModel: (modelId: string) => Promise<boolean>;
  readonly onCloseDetail: () => void;
  readonly onCloseMenu: () => void;
  readonly onClosePosition: () => void;
  readonly onCloseStorage: () => void;
}

/**
 * 统一挂载桌崽图鉴相关的三个弹框，保持主页面结构清晰轻量。
 * @param props 弹框显隐、模型与存储目录状态及操作回调。
 * @returns 当前处于打开状态的弹框组合。
 */
export function PetGalleryDialogs({
  detailEntry,
  menuOpen,
  positionOpen,
  storageOpen,
  activeId,
  petEnabled,
  switching,
  renderPrecision,
  models,
  onSelectCharacter,
  onRemoveModel,
  onCloseDetail,
  onCloseMenu,
  onClosePosition,
  onCloseStorage,
}: PetGalleryDialogsProps) {
  return (
    <>
      {detailEntry && (
        <PetDetailDialog
          entry={detailEntry}
          activeId={activeId}
          petEnabled={petEnabled}
          installedMap={models.installedMap}
          downloadingMap={models.downloadingMap}
          switching={switching}
          renderPrecision={renderPrecision}
          onSelectCharacter={onSelectCharacter}
          onDownload={models.downloadModel}
          onCancelDownload={models.cancelDownload}
          onRemoveModel={onRemoveModel}
          onClose={onCloseDetail}
        />
      )}
      {menuOpen && <PetMenuSettingsDialog onClose={onCloseMenu} />}
      {positionOpen && <PetPositionDialog onClose={onClosePosition} />}
      {storageOpen && (
        <PetStorageDialog
          installed={models.installed}
          totalBytes={models.totalInstalledBytes}
          importing={models.importing}
          sourceConfig={models.sourceConfig}
          catalogLoading={models.catalogStatus === 'loading'}
          storageDir={models.storageDir}
          migratingDir={models.migratingDir}
          migrationNotice={models.migrationNotice}
          error={models.error}
          hasActiveDownloads={Object.keys(models.downloadingMap).length > 0}
          onPickStorageDir={models.pickAndChangeStorageDir}
          onResetStorageDir={models.resetStorageDir}
          onRemoveModel={onRemoveModel}
          onClearStaging={models.clearStaging}
          onImportDevModels={models.importDevModels}
          onSaveSource={models.saveSourceConfig}
          onRefreshCatalog={() => models.refreshRemoteCatalog()}
          onClose={onCloseStorage}
        />
      )}
    </>
  );
}
