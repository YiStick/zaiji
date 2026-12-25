/** @file 桌崽主页面（2.0 catalog 骨架）：全式神 3D 桌崽图鉴、筛选检索、按需下载与 3D 详情预览。 */
import { useMemo, useState } from 'react';
import { NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { paginationRange } from '../../shared/pagination';
import { filterPetEntries } from './components/pet-display-format';
import {
  PetFilterBar,
  type PetRarityFilter,
  type PetStatusFilter,
} from './components/PetFilterBar';
import { PetGalleryDialogs } from './components/PetGalleryDialogs';
import {
  DEFAULT_PET_CARD_PAGE_SIZE,
  PetGalleryGridSection,
  type PetCardPageSize,
} from './components/PetGalleryGridSection';
import { PetHeaderActions } from './components/PetHeaderActions';
import type { useDesktopPet } from './hooks/useDesktopPet';
import { usePetCharacter } from './hooks/usePetCharacter';
import { usePetModels } from './hooks/usePetModels';
import { usePetRenderPrecision } from './hooks/usePetRenderPrecision';
import { pickPreferredPetModelId } from './model/pet-catalog';
import './styles/pet-settings.css';
import './styles/pet-gallery.css';
import './styles/desktop-pet-20.css';

/** 桌崽页面与主应用共享桌宠窗口开关状态。 */
interface DesktopPetPageProps {
  /** 主应用唯一的桌宠控制状态，切换页面时持续保持。 */
  readonly pet: ReturnType<typeof useDesktopPet>;
}

/**
 * 展示桌崽图鉴与本地 3D 模型管理页面，支持按需下载、3D 互动预览与右键菜单自定义。
 * @param props 主应用持有的桌宠开关状态。
 * @returns 桌崽主页面节点。
 */
export function DesktopPetPage({ pet }: DesktopPetPageProps) {
  const models = usePetModels();
  const installedIds = useMemo(() => models.installed.map((item) => item.id), [models.installed]);
  const selection = usePetCharacter(models.manifestMap, installedIds);
  const renderPrecision = usePetRenderPrecision();
  const [rarity, setRarity] = useState<PetRarityFilter>('all');
  const [status, setStatus] = useState<PetStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<PetCardPageSize>(DEFAULT_PET_CARD_PAGE_SIZE);
  const [guideHint, setGuideHint] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [positionOpen, setPositionOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);

  const installedCount = useMemo(
    () =>
      models.entries.filter((e) => e.skins.some((s) => Boolean(models.installedMap[s.id]))).length,
    [models.entries, models.installedMap],
  );
  const filteredEntries = useMemo(
    () =>
      filterPetEntries({
        entries: models.entries,
        installedMap: models.installedMap,
        activeId: selection.id,
        rarity,
        status,
        query,
      }),
    [models.entries, models.installedMap, query, rarity, selection.id, status],
  );
  const { pages, current } = paginationRange(filteredEntries.length, pageSize, page);
  const pageEntries = filteredEntries.slice(current * pageSize, (current + 1) * pageSize);
  const activeEntry = models.entries.find((e) => e.skins.some((s) => s.id === selection.id));
  const detailEntry = detailId ? models.entries.find((e) => e.shikigamiId === detailId) : undefined;

  /** 切换桌宠开关；0 已下载模型开启时弹出清晰引导而非空窗报错。@returns 切换任务。 */
  async function handleTogglePet(): Promise<void> {
    setGuideHint('');
    if (!pet.enabled) {
      if (models.installed.length === 0) {
        setGuideHint(
          '当前本机尚无已下载的 3D 桌崽模型，请先下载模型或在「本地空间」中导入测试素材。',
        );
        return;
      }
      if (!selection.id && selection.preferredId) await selection.select(selection.preferredId);
    }
    await pet.changeEnabled(!pet.enabled);
  }

  /** 删除本地模型后同步处理当前激活形象与桌宠窗口，回退时仍优先不知火 · 蝶步韶华。@param modelId 待删模型标识。@returns 是否成功。 */
  async function handleRemoveModel(modelId: string): Promise<boolean> {
    const ok = await models.removeModel(modelId);
    if (ok && selection.id === modelId) {
      const remaining = pickPreferredPetModelId(installedIds.filter((id) => id !== modelId));
      await selection.select(remaining);
      if (!remaining && pet.enabled) await pet.changeEnabled(false);
    }
    return ok;
  }

  const activeError = pet.error || selection.error || models.error || renderPrecision.error;
  const switching = selection.busy || pet.busy;

  return (
    <PageFrame
      page={pageDefinitions['desktop-pet']}
      skeleton="catalog"
      headerVariant="compact"
      className="pet-page"
      actions={
        <PetHeaderActions
          petReady={pet.ready}
          petEnabled={pet.enabled}
          petBusy={pet.busy}
          totalBytes={models.totalInstalledBytes}
          activeCharacter={selection.character}
          renderPrecision={renderPrecision.precision}
          renderPrecisionBusy={renderPrecision.busy}
          onChangeRenderPrecision={(next) => void renderPrecision.setPrecision(next)}
          onTogglePet={() => void handleTogglePet()}
          onOpenActiveDetail={() => activeEntry && setDetailId(activeEntry.shikigamiId)}
          onOpenMenuSettings={() => setMenuOpen(true)}
          onOpenPositionSettings={() => setPositionOpen(true)}
          onOpenStorage={() => setStorageOpen(true)}
        />
      }
    >
      {guideHint && <NoticeBanner tone="info">{guideHint}</NoticeBanner>}
      {activeError && <NoticeBanner tone="danger">{activeError}</NoticeBanner>}
      <PetFilterBar
        rarity={rarity}
        status={status}
        query={query}
        installedCount={installedCount}
        matchedCount={filteredEntries.length}
        onRarityChange={(next) => {
          setRarity(next);
          setPage(0);
        }}
        onStatusChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
        onQueryChange={(next) => {
          setQuery(next);
          setPage(0);
        }}
      />
      <PetGalleryGridSection
        pageEntries={pageEntries}
        total={filteredEntries.length}
        current={current}
        pages={pages}
        pageSize={pageSize}
        activeId={selection.id}
        installedMap={models.installedMap}
        downloadingMap={models.downloadingMap}
        switching={switching}
        onOpenDetail={(target) => setDetailId(target.shikigamiId)}
        onSelectCharacter={(id) => void selection.select(id)}
        onDownload={(skin) => void models.downloadModel(skin)}
        onCancelDownload={(modelId) => void models.cancelDownload(modelId)}
        onPage={setPage}
        onPageSize={(size) => {
          setPageSize(size);
          setPage(0);
        }}
      />
      <PetGalleryDialogs
        detailEntry={detailEntry}
        menuOpen={menuOpen}
        positionOpen={positionOpen}
        storageOpen={storageOpen}
        activeId={selection.id}
        petEnabled={pet.ready && pet.enabled && !pet.busy}
        switching={switching}
        renderPrecision={renderPrecision.precision}
        models={models}
        onSelectCharacter={selection.select}
        onRemoveModel={handleRemoveModel}
        onCloseDetail={() => setDetailId(null)}
        onCloseMenu={() => setMenuOpen(false)}
        onClosePosition={() => setPositionOpen(false)}
        onCloseStorage={() => setStorageOpen(false)}
      />
    </PageFrame>
  );
}
