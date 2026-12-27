/** @file 在同一分类中展示成就进度、奖励和角色空间徽章，复用 @zaiji/ui FilterChip、Badge、NoticeBanner 与 EmptyState。 */
import { useMemo, useState } from 'react';
import {
  Badge,
  ChoiceMenu,
  EmptyState,
  FilterChip,
  Input,
  ListPagination,
  NoticeBanner,
  SectionHeader,
  type ChoiceOption,
} from '@zaiji/ui';
import { paginationRange } from '../../../shared/pagination';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import {
  buildSortedAchievements,
  buildSortedBadges,
  filterHonorAchievements,
  filterHonorBadges,
} from '../model/honors-catalog';
import { AchievementCard } from './AchievementCard';
import { BadgeCard } from './BadgeCard';
import './honors.css';

/** 卡片分页支持的数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
type CardPageSize = (typeof CARD_PAGE_SIZES)[number];

/** 成就状态筛选选项。 */
const ACHIEVEMENT_STATUS_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部状态' },
  { value: 'finished', label: '已完成' },
  { value: 'unfinished', label: '未完成' },
];

/** 徽章状态筛选选项。 */
const BADGE_STATUS_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部状态' },
  { value: 'owned', label: '已获得' },
  { value: 'missing', label: '未获得' },
  { value: 'unknown', label: '状态未读取' },
];

/** HonorsPanel 的输入与交互契约，各字段保留业务说明。 */
interface HonorsPanelProps {
  /** 当前角色快照；未读取的分类保留未知。 */
  data: AccountSnapshot;
  /** 每页卡片数量及其更新方法。 */
  pageSize?: CardPageSize;
  onPageSizeChange?: (size: CardPageSize) => void;
}

/** 按子分类提取成就或徽章错误信息：识别 `domain_readers.py` 中 `achievements: ...; badges: ...` 分段前缀，防止单侧失败抹杀另一侧已读数据。 */
function resolveHonorSideError(
  errors: AccountSnapshot['errors'],
  side: 'achievements' | 'badges',
): string {
  if (errors?.[side]) return errors[side];
  const combined = errors?.honors ?? '';
  if (!combined || !/(?:^|;\s*)(?:achievements|badges):/.test(combined)) return combined;
  return combined
    .split(/;\s*/)
    .filter((p) => p.startsWith(`${side}:`))
    .join('; ');
}

/**
 * 展示成就和徽章，并按当前账号筛选、分页。
 * @param props 当前账号快照和共享的卡片分页设置。
 * @returns 成就与徽章页面。
 */
export function HonorsPanel({ data, pageSize = 12, onPageSizeChange }: HonorsPanelProps) {
  /** 当前子分类、搜索词、状态筛选和页码。 */
  const [section, setSection] = useState<'achievements' | 'badges'>('achievements');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const normalizedQuery = query.trim().toLowerCase();

  const achievementsError = resolveHonorSideError(data.errors, 'achievements');
  const badgesError = resolveHonorSideError(data.errors, 'badges');
  const activeError = section === 'achievements' ? achievementsError : badgesError;

  const selectedAchievements = useMemo(
    () => (achievementsError ? undefined : buildSortedAchievements(data.achievements)),
    [achievementsError, data.achievements],
  );
  const achievements = useMemo(
    () => filterHonorAchievements(selectedAchievements, status, normalizedQuery),
    [selectedAchievements, status, normalizedQuery],
  );
  const cleanRawBadges = badgesError ? null : data.badges;
  const sortedBadges = useMemo(() => buildSortedBadges(cleanRawBadges), [cleanRawBadges]);
  const badges = useMemo(
    () => filterHonorBadges(sortedBadges, status, normalizedQuery),
    [sortedBadges, status, normalizedQuery],
  );
  /** 搜索或账号切换后页码始终落在有效范围。 */
  const total = section === 'badges' ? badges.length : (achievements?.length ?? 0);
  const { current } = paginationRange(total, pageSize, page);
  return (
    <section className="appearance-panel honors-panel" aria-label="成就与徽章">
      <SectionHeader
        level={3}
        size="card"
        title="成就与徽章"
        description="查看非酋召唤、秘闻制霸和角色空间徽章。"
      />
      <div className="appearance-kinds" aria-label="成就与徽章分类">
        <FilterChip
          active={section === 'achievements'}
          onToggle={() => {
            setSection('achievements');
            setStatus('all');
            setPage(0);
          }}
        >
          成就 {selectedAchievements?.length ?? '—'}
        </FilterChip>
        <FilterChip
          active={section === 'badges'}
          onToggle={() => {
            setSection('badges');
            setStatus('all');
            setPage(0);
          }}
        >
          徽章 {cleanRawBadges == null ? '—' : `${cleanRawBadges.length} / ${sortedBadges.length}`}
        </FilterChip>
      </div>
      <div className="appearance-tools">
        <Input
          controlSize="sm"
          aria-label="搜索成就或徽章"
          placeholder="搜索名称、描述或奖励"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        <ChoiceMenu
          size="sm"
          ariaLabel={section === 'achievements' ? '成就状态' : '徽章状态'}
          value={status}
          options={section === 'achievements' ? ACHIEVEMENT_STATUS_OPTIONS : BADGE_STATUS_OPTIONS}
          onChange={(nextStatus) => {
            setStatus(nextStatus);
            setPage(0);
          }}
        />
        <Badge tone="neutral">{total.toLocaleString()} 项</Badge>
      </div>
      {activeError && <NoticeBanner tone="danger">读取失败：{activeError}</NoticeBanner>}
      {section === 'achievements' ? (
        !achievements ? (
          <EmptyState
            icon="folder"
            title={
              achievementsError
                ? '成就数据读取失败，请重新读取账号。'
                : '成就尚未读取，请重新读取账号。'
            }
            description="重新读取当前角色快照后即可展示非酋召唤与秘闻制霸进度。"
          />
        ) : (
          <div className="honors-list">
            {achievements.slice(current * pageSize, (current + 1) * pageSize).map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </div>
        )
      ) : (
        <>
          {cleanRawBadges == null && !badgesError && (
            <NoticeBanner tone="info">徽章状态尚未读取，请重新读取账号。</NoticeBanner>
          )}
          <div className="honor-badge-grid">
            {badges.slice(current * pageSize, (current + 1) * pageSize).map((item) => (
              <BadgeCard key={item.id} badge={item} />
            ))}
          </div>
        </>
      )}
      {total === 0 && (section === 'badges' || achievements) && (
        <EmptyState
          icon="search"
          title="没有找到符合条件的数据"
          description="可切换筛选状态或清空搜索关键词后重试。"
        />
      )}
      <ListPagination
        className="appearance-pagination"
        total={total}
        page={current + 1}
        pageSize={pageSize}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        onPageSizeChange={(size) => {
          if (size === 8 || size === 9 || size === 12) {
            onPageSizeChange?.(size);
            setPage(0);
          }
        }}
        hideOnSinglePage
      />
    </section>
  );
}
