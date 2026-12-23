/** @file 桌崽图鉴响应式网格、空态引导与分页控制区块。 */
import { EmptyState, ListPagination, ResponsiveGrid } from '@zaiji/ui';
import type { PetCharacterId } from '../model/pet-catalog';
import type { PetShikigamiEntry, PetShikigamiSkin } from '../model/pet-shikigami-catalog';
import type { InstalledPetModel, PetDownloadProgress } from '../services/pet-model-bridge';
import { PetShikigamiCard } from './PetShikigamiCard';

/** 桌崽图鉴卡片分页可选条数列表。 */
export const PET_CARD_PAGE_SIZES = [8, 9, 12] as const;

/** 桌崽图鉴单页卡片数量类型。 */
export type PetCardPageSize = (typeof PET_CARD_PAGE_SIZES)[number];

/** 桌崽图鉴初次打开默认每页显示 12 项。 */
export const DEFAULT_PET_CARD_PAGE_SIZE: PetCardPageSize = 12;

/** PetGalleryGridSection 的输入与交互契约。 */
export interface PetGalleryGridSectionProps {
  /** 当前页待渲染的式神条目列表。 */
  readonly pageEntries: readonly PetShikigamiEntry[];
  /** 筛选后命中的总条数。 */
  readonly total: number;
  /** 当前页码（0 起始）与总页数。 */
  readonly current: number;
  readonly pages: number;
  /** 每页卡片数量。 */
  readonly pageSize: PetCardPageSize;
  /** 当前已激活桌崽模型编号。 */
  readonly activeId: PetCharacterId | null;
  /** 本地已安装模型索引与下载中进度索引。 */
  readonly installedMap: Readonly<Record<string, InstalledPetModel>>;
  readonly downloadingMap: Readonly<Record<string, PetDownloadProgress>>;
  /** 是否正在切换模型中。 */
  readonly switching: boolean;
  /** 卡片与分页交互回调。 */
  readonly onOpenDetail: (entry: PetShikigamiEntry) => void;
  readonly onSelectCharacter: (modelId: PetCharacterId) => void;
  readonly onDownload: (skin: PetShikigamiSkin) => void;
  readonly onCancelDownload: (modelId: string) => void;
  readonly onPage: (next: number) => void;
  readonly onPageSize: (size: PetCardPageSize) => void;
}

/** 校验并收窄外部传入的每页条数。@param value 待校验条数。@returns 是否属于合法档位。 */
function isPetCardPageSize(value: number): value is PetCardPageSize {
  return (PET_CARD_PAGE_SIZES as readonly number[]).includes(value);
}

/** 渲染桌崽式神网格（空态使用 @zaiji/ui EmptyState）及底部分页栏。 */
export function PetGalleryGridSection({
  pageEntries,
  total,
  current,
  pageSize,
  activeId,
  installedMap,
  downloadingMap,
  switching,
  onOpenDetail,
  onSelectCharacter,
  onDownload,
  onCancelDownload,
  onPage,
  onPageSize,
}: PetGalleryGridSectionProps) {
  return (
    <>
      {pageEntries.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有找到符合条件的式神桌崽。"
          description="可以调整稀有度、本地下载状态或清空搜索关键词后重试。"
        />
      ) : (
        <section aria-label="桌崽式神图鉴列表">
          <ResponsiveGrid preset="cards" className="pet-card-grid">
            {pageEntries.map((entry) => (
              <PetShikigamiCard
                key={entry.shikigamiId}
                entry={entry}
                activeId={activeId}
                installedMap={installedMap}
                downloadingMap={downloadingMap}
                switching={switching}
                onOpenDetail={onOpenDetail}
                onSelectCharacter={onSelectCharacter}
                onDownload={onDownload}
                onCancelDownload={onCancelDownload}
              />
            ))}
          </ResponsiveGrid>
        </section>
      )}
      <ListPagination
        className="pet-gallery-pagination"
        total={total}
        page={current + 1}
        pageSize={pageSize}
        onPageChange={(nextPage) => onPage(nextPage - 1)}
        pageSizeOptions={PET_CARD_PAGE_SIZES}
        onPageSizeChange={(nextSize) => {
          if (isPetCardPageSize(nextSize)) onPageSize(nextSize);
        }}
        hideOnSinglePage
      />
    </>
  );
}
