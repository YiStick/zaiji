/**
 * @file 展示读取结果的分类标签、式神总览面板、筛选工具栏及御魂三档详情抽屉。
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
import { HeroOverviewPanel } from './HeroOverviewPanel';
import { HonorsPanel } from './HonorsPanel';
import { HunlingGrid } from './HunlingGrid';
import { ResourceInventory } from './ResourceInventory';
import { ResourceSummary } from './ResourceSummary';
import { RoleGrid } from './RoleGrid';
import { SoulGrid } from './SoulGrid';

/** 卡片分页支持的数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
/** 使用卡片分页条数选择的分类集合（式神碎片固定每页 20 项，不复用 8/9/12 选项）。 */
const CARD_SIZE_TABS = new Set(['souls', 'hunlings', 'skin_fragments']);

/**
 * 显示读取结果、式神总览、筛选分页与御魂三档详情抽屉。
 * @param props 账号数据、筛选状态、分页状态及对应更新函数。
 * @returns 账号数据面板。
 */
export function DataPanel(props: DataPanelProps) {
  const {
    data,
    tab,
    selectTab,
    lists,
    query,
    setQuery,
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
        onSelectTab={(key) => {
          setInspected(null);
          selectTab(key);
        }}
      />
      {tab === 'heroes' ? (
        <HeroOverviewPanel
          data={data}
          heroRows={lists.heroes}
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(0);
          }}
          category={fragmentCategory}
          onCategoryChange={(value) => {
            setFragmentCategory(value);
            setPage(0);
          }}
        />
      ) : tab === 'honors' ? (
        <HonorsPanel data={data} pageSize={cardPageSize} onPageSizeChange={setCardPageSize} />
      ) : tab === 'appearance' ? (
        <>
          {data.errors?.items && (
            <NoticeBanner tone="danger">读取失败：{data.errors.items}</NoticeBanner>
          )}
          <AppearancePanel
            items={data.errors?.items ? null : data.items}
            capturedAt={data.captured_at}
            pageSize={cardPageSize}
            onPageSizeChange={setCardPageSize}
          />
        </>
      ) : tab === 'inventory' ? (
        <>
          {data.errors?.items && (
            <NoticeBanner tone="danger">读取失败：{data.errors.items}</NoticeBanner>
          )}
          <ResourceInventory
            items={data.errors?.items ? null : data.items}
            readFailed={Boolean(data.errors?.items)}
          />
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
          <DataTable
            tab={tab}
            rows={filtered}
            current={current}
            pageSize={pageSize}
            unavailable={lists[tab] == null}
          />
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
              hideOnSinglePage={isCardSizedTab || tab === 'fragments'}
            />
          )}
        </>
      )}
      <AssetDetailDrawer target={inspected} onClose={() => setInspected(null)} />
    </section>
  );
}
