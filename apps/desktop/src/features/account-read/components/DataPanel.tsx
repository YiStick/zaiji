/**
 * @file 展示读取结果的分类标签、吸顶筛选工具栏、式神卡/宽表双视图及御魂三档详情抽屉。
 */
import { useMemo, useState } from 'react';
import { ListPagination, NoticeBanner } from '@zaiji/ui';
import { AppearancePanel } from '../../appearance/AppearancePanel';
import { getDatasetTotal } from '../model/dataset-total';
import type { InspectedAssetTarget } from './AssetDetailDrawer';
import { AssetDetailDrawer } from './AssetDetailDrawer';
import type { DataPanelProps } from './data-panel-types';
import {
  DATA_PANEL_NON_COUNT_TABS,
  DATA_PANEL_VISIBLE_LABELS,
  DataPanelTopbar,
} from './DataPanelTopbar';
import { DatasetFilters } from './DatasetFilters';
import { DataTable } from './DataTable';
import { FragmentFilters } from './FragmentFilters';
import { FragmentGrid } from './FragmentGrid';
import { HeroCardGrid } from './HeroCardGrid';
import { HonorsPanel } from './HonorsPanel';
import { HunlingGrid } from './HunlingGrid';
import { ResourceInventory } from './ResourceInventory';
import { ResourceSummary } from './ResourceSummary';
import { RoleGrid } from './RoleGrid';
import { SoulGrid } from './SoulGrid';

/** 卡片分页支持的数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
/** 使用卡片分页条数选择的分类集合。 */
const CARD_SIZE_TABS = new Set(['souls', 'hunlings', 'fragments', 'skin_fragments']);

/**
 * 显示读取结果、吸顶筛选分页、式神卡/表切换与御魂三档详情抽屉。
 * @param props 账号数据、筛选状态、分页状态及对应更新函数。
 * @returns 账号数据面板。
 */
export function DataPanel(props: DataPanelProps) {
  const {
    data,
    tab,
    selectTab,
    lists,
    setPage,
    fragmentCategory,
    setFragmentCategory,
    cardPageSize,
    setCardPageSize,
    failureKey,
    filtered,
    current,
    pageSize,
  } = props;
  const [inspected, setInspected] = useState<InspectedAssetTarget | null>(null);
  const [heroViewMode, setHeroViewMode] = useState<'table' | 'cards'>('table');

  const pageRows = useMemo(
    () => filtered.slice(current * pageSize, (current + 1) * pageSize),
    [filtered, current, pageSize],
  );
  const tabTotals = useMemo(() => {
    const totals: Record<string, string> = {};
    for (const key of DATA_PANEL_VISIBLE_LABELS) {
      if (DATA_PANEL_NON_COUNT_TABS.has(key)) continue;
      totals[key] =
        key === 'items'
          ? (lists.items?.length.toLocaleString() ?? '—')
          : (getDatasetTotal(key, lists[key])?.toLocaleString() ?? '—');
    }
    return totals;
  }, [lists]);
  const isCardSizedTab = CARD_SIZE_TABS.has(tab);

  return (
    <section className="panel data-panel">
      <DataPanelTopbar
        tab={tab}
        tabTotals={tabTotals}
        heroViewMode={heroViewMode}
        onSelectTab={(key) => {
          setInspected(null);
          selectTab(key);
        }}
        onHeroViewModeChange={setHeroViewMode}
      />
      {tab === 'honors' ? (
        <HonorsPanel data={data} pageSize={cardPageSize} onPageSizeChange={setCardPageSize} />
      ) : tab === 'appearance' ? (
        <AppearancePanel
          items={data.errors?.items ? null : data.items}
          capturedAt={data.captured_at}
          pageSize={cardPageSize}
          onPageSizeChange={setCardPageSize}
        />
      ) : tab === 'inventory' ? (
        <>
          {data.errors?.items && (
            <NoticeBanner tone="danger">读取失败：{data.errors.items}</NoticeBanner>
          )}
          <ResourceInventory items={data.items} />
        </>
      ) : (
        <>
          {tab === 'items' && <ResourceSummary items={lists.items} />}
          <DatasetFilters {...props} />
          {data.errors?.[failureKey] && (
            <NoticeBanner tone="danger">读取失败：{data.errors[failureKey]}</NoticeBanner>
          )}
          {tab === 'fragments' && lists.fragments && (
            <FragmentFilters
              rows={lists.fragments}
              category={fragmentCategory}
              onSelect={(value) => {
                setFragmentCategory(value);
                setPage(0);
              }}
            />
          )}
          {tab === 'heroes' && lists.heroes && (
            <FragmentFilters
              rows={lists.heroes}
              heroes
              available={!data.errors?.heroes}
              category={fragmentCategory}
              onSelect={(value) => {
                setFragmentCategory(value);
                setPage(0);
              }}
            />
          )}
          {tab === 'fragments' && filtered.length > 0 && <FragmentGrid rows={pageRows} />}
          {tab === 'skin_fragments' && filtered.length > 0 && <FragmentGrid skin rows={pageRows} />}
          {tab === 'hunlings' && filtered.length > 0 && <HunlingGrid rows={pageRows} />}
          {tab === 'roles' && filtered.length > 0 && <RoleGrid rows={filtered} />}
          {tab === 'souls' && filtered.length > 0 && (
            <SoulGrid
              rows={pageRows}
              onInspectSoul={(row) => setInspected({ kind: 'soul', row })}
            />
          )}
          {tab === 'heroes' && heroViewMode === 'cards' && filtered.length > 0 ? (
            <HeroCardGrid rows={pageRows} />
          ) : (
            <DataTable
              tab={tab}
              rows={filtered}
              current={current}
              pageSize={pageSize}
              unavailable={lists[tab] == null}
            />
          )}
          {tab !== 'roles' && (
            <ListPagination
              className="pagination"
              total={filtered.length}
              page={current + 1}
              pageSize={isCardSizedTab ? cardPageSize : pageSize}
              onPageChange={(nextPage) => setPage(nextPage - 1)}
              pageSizeOptions={isCardSizedTab ? CARD_PAGE_SIZES : undefined}
              onPageSizeChange={
                isCardSizedTab
                  ? (size) => {
                      if (size === 8 || size === 9 || size === 12) {
                        setCardPageSize(size);
                        setPage(0);
                      }
                    }
                  : undefined
              }
              hideOnSinglePage={isCardSizedTab}
            />
          )}
        </>
      )}
      <AssetDetailDrawer target={inspected} onClose={() => setInspected(null)} />
    </section>
  );
}
