/** @file 外观分类页，复用 @zaiji/ui FilterChip、NoticeBanner、EmptyState、Badge 与 ResponsiveGrid。 */
import { useMemo, useState } from 'react';
import {
  Badge,
  ChoiceMenu,
  EmptyState,
  FilterChip,
  Input,
  ListPagination,
  NoticeBanner,
  ResponsiveGrid,
  SectionHeader,
} from '@zaiji/ui';
import { paginationRange } from '../../shared/pagination';
import type { AssetItem } from '../../shared/types/asset-types';
import { AppearanceCard } from './AppearanceCard';
import type { AppearanceEntry } from './catalog';
import { appearanceCatalog } from './catalog';
import { appearanceOwnership } from './ownership';
import { appearancePriority } from './priority';
import '../../shared/styles/appearance.css';

/** 四类外观与页面标签。 */
const kinds: { key: AppearanceEntry['kind']; label: string }[] = [
  { key: 'frame', label: '头像框' },
  { key: 'yard', label: '庭院' },
  { key: 'skin', label: '皮肤' },
  { key: 'battle', label: '战斗主题' },
];

/** 卡片分页支持的数量档位。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
/** 外观卡片每页显示数量档位。 */
type AppearancePageSize = (typeof CARD_PAGE_SIZES)[number];

/** 持有状态筛选下拉选项。 */
const STATUS_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'owned', label: '已持有' },
  { value: 'missing', label: '未持有' },
  { value: 'unknown', label: '状态未读取' },
] as const;

/** AppearancePanel 的输入与交互契约，各字段保留业务说明。 */
interface AppearancePanelProps {
  items: AssetItem[] | null | undefined;
  capturedAt?: string | null;
  pageSize: AppearancePageSize;
  onPageSizeChange: (size: AppearancePageSize) => void;
}

/**
 * 根据角色快照展示、筛选和分页外观卡片。
 * @param props 当前角色的资源记录。
 * @returns 外观资产页面。
 */
export function AppearancePanel({
  items,
  capturedAt,
  pageSize,
  onPageSizeChange,
}: AppearancePanelProps) {
  /** kind、query、status 和 page 控制当前浏览条件。 */
  const [kind, setKind] = useState<AppearanceEntry['kind']>('skin');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  /** category 筛选资料中的分类或标签。 */
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(0);
  /** amounts 缓存当前账号资源数量，避免每张卡片重复遍历资源列表。 */
  const amounts = useMemo(
    () => (items ? new Map(items.map((item) => [String(item.id), item])) : null),
    [items],
  );
  /** rows 根据当前账号状态和筛选条件生成，每条数据保留来源编号用于关联。 */
  /** categories 是当前外观类型提供的分类与标签。 */
  const categories = useMemo(
    () => [
      ...new Set(
        appearanceCatalog
          .filter((entry) => entry.kind === kind)
          .flatMap((entry) => [entry.category, ...(entry.tags ?? [])])
          .filter((value): value is string => Boolean(value)),
      ),
    ],
    [kind],
  );
  const rows = useMemo(
    () =>
      appearanceCatalog
        .filter((entry) => entry.kind === kind)
        .sort((left, right) => appearancePriority(right) - appearancePriority(left))
        .map((entry) => ({
          entry,
          ownership: appearanceOwnership(entry, amounts, capturedAt),
        }))
        .filter(
          ({ entry, ownership }) =>
            (status === 'all' || status === ownership) &&
            (category === 'all' || entry.category === category || entry.tags?.includes(category)) &&
            `${entry.name} ${entry.ownerName ?? ''}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        ),
    [kind, query, status, category, amounts, capturedAt],
  );
  /** current 防止账号切换或筛选后页码越界。 */
  const { current } = paginationRange(rows.length, pageSize, page);
  const categoryOptions = useMemo(
    () => [
      { value: 'all', label: '全部分类' },
      ...categories.map((value) => ({ value, label: value })),
    ],
    [categories],
  );
  return (
    <section className="appearance-panel" aria-label="外观资产">
      <SectionHeader
        level={3}
        size="card"
        title="外观资产"
        description="查看角色皮肤、头像框、庭院和战斗主题。"
      />
      <div className="appearance-kinds" aria-label="外观分类">
        {kinds.map((item) => (
          <FilterChip
            key={item.key}
            active={kind === item.key}
            onToggle={() => {
              setKind(item.key);
              setPage(0);
              setStatus('all');
              setCategory('all');
            }}
          >
            {item.label}
          </FilterChip>
        ))}
      </div>
      {kind === 'frame' && (
        <NoticeBanner tone="info">
          头像框按已读取的限时记录显示状态；特殊解锁及其他未核实的状态显示未读取。
        </NoticeBanner>
      )}
      <div className="appearance-tools">
        <Input
          controlSize="sm"
          aria-label="搜索外观"
          placeholder="搜索名称或所属角色"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <ChoiceMenu
          size="sm"
          ariaLabel="外观分类筛选"
          value={category}
          options={categoryOptions}
          onChange={(next) => {
            setCategory(next);
            setPage(0);
          }}
        />
        <ChoiceMenu
          size="sm"
          ariaLabel="外观持有状态"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(next) => {
            setStatus(next);
            setPage(0);
          }}
        />
        <Badge tone="neutral">{rows.length.toLocaleString()} 项</Badge>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon="search"
          title="没有找到符合条件的外观"
          description="可切换外观分类、持有状态或清空搜索关键词后重试。"
        />
      ) : (
        <ResponsiveGrid preset="cards" className={`appearance-grid appearance-${kind}-grid`}>
          {rows.slice(current * pageSize, (current + 1) * pageSize).map(({ entry, ownership }) => (
            <AppearanceCard
              key={`${entry.kind}-${entry.id}`}
              entry={entry}
              ownership={ownership}
              item={amounts?.get(entry.id)}
            />
          ))}
        </ResponsiveGrid>
      )}
      <ListPagination
        className="appearance-pagination"
        total={rows.length}
        page={current + 1}
        pageSize={pageSize}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        hideOnSinglePage
        onPageSizeChange={(size) => {
          const valid = CARD_PAGE_SIZES.find((item) => item === size);
          if (valid != null) {
            onPageSizeChange(valid);
            setPage(0);
          }
        }}
      />
    </section>
  );
}
