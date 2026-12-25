/** @file 浏览近半年（180 天内）已核对博主方案码，支持四大平台、作者、分类与练度筛选。 */
import { useId, useState } from 'react';
import {
  Button,
  ChoiceMenu,
  ListPagination,
  PlatformIcon,
  SectionHeader,
  type ChoiceOption,
} from '@zaiji/ui';
import { paginationRange } from '../../../shared/pagination';
import { creatorSchemes, filterCreatorSchemes, sortedCreatorNames } from '../model/creator-schemes';
import { CREATOR_PLATFORM_LABELS } from '../model/creator-sources';
import type { CreatorPlatform } from '../model/discard-types';
import { CreatorSchemeCard } from './CreatorSchemeCard';
import '../styles/creator-schemes.css';
import '../styles/creator-schemes-v2.css';

/** 卡片分页支持的数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;
type CardPageSize = (typeof CARD_PAGE_SIZES)[number];
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;

/** 方案分类筛选选项。 */
const SCHEME_KIND_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部分类' },
  { value: 'discard', label: '弃置码' },
  { value: 'enhance', label: '强化码' },
];

/** 适用练度筛选选项。 */
const SCHEME_TIER_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部练度' },
  ...['通用', '新手', '中练度', '中高练度', '高练度'].map((name) => ({ value: name, label: name })),
];

/** 按拼音排序的近半年入库博主名单。 */
const authors = sortedCreatorNames(creatorSchemes);

/** 四大内容平台筛选选项。 */
const platformOptions: ReadonlyArray<{
  readonly key: CreatorPlatform | '';
  readonly label: string;
}> = [
  { key: '', label: '全部平台' },
  { key: 'bilibili', label: CREATOR_PLATFORM_LABELS.bilibili },
  { key: 'weibo', label: CREATOR_PLATFORM_LABELS.weibo },
  { key: 'douyin', label: CREATOR_PLATFORM_LABELS.douyin },
  { key: 'xiaohongshu', label: CREATOR_PLATFORM_LABELS.xiaohongshu },
];

/**
 * 展示近半年（180 天内）博主方案码目录，超期旧码自动下架，支持平台筛选与码内规则预览。
 * @returns 近半年博主方案码页面区块。
 */
export function CreatorSchemes() {
  const [platform, setPlatform] = useState<CreatorPlatform | ''>('');
  const [author, setAuthor] = useState('');
  const [kind, setKind] = useState('');
  const [tier, setTier] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  const panelId = useId();

  const filtered = filterCreatorSchemes(creatorSchemes, author, kind, tier, platform);
  const { current } = paginationRange(filtered.length, size, page);

  return (
    <section aria-label="博主方案码（近半年）">
      <div className="discard-panel">
        <SectionHeader
          title="博主方案码（近半年）"
          description="仅保留近 180 天内公开发布、弃置与强化成对完整且经双解码核验的游戏二维码；支持点击查看码内全部规则。"
        />

        <div className="scheme-platform-bar" role="group" aria-label="按来源平台筛选">
          {platformOptions.map((opt) => (
            <Button
              key={opt.key || 'all'}
              size="xs"
              variant="ghost"
              className={`rule-chip${platform === opt.key ? ' active' : ''}`}
              active={platform === opt.key}
              onClick={() => {
                setPlatform(opt.key);
                setPage(0);
              }}
            >
              {opt.key && <PlatformIcon platform={opt.key} size={15} />}
              <span>{opt.label}</span>
            </Button>
          ))}
        </div>

        <div className="discard-author-tabs" role="group" aria-label="按博主筛选">
          <Button
            size="sm"
            variant={author === '' ? 'primary' : 'secondary'}
            className={author === '' ? 'primary' : 'outline'}
            active={author === ''}
            onClick={() => {
              setAuthor('');
              setPage(0);
            }}
          >
            全部博主
          </Button>
          {authors.map((name) => (
            <Button
              key={name}
              size="sm"
              variant={author === name ? 'primary' : 'secondary'}
              className={author === name ? 'primary' : 'outline'}
              active={author === name}
              onClick={() => {
                setAuthor(name);
                setPage(0);
              }}
            >
              {name}
            </Button>
          ))}
        </div>

        <div className="discard-filters">
          <div className="discard-filter-field">
            <span>方案分类</span>
            <ChoiceMenu
              size="sm"
              fullWidth
              ariaLabel="方案分类"
              value={kind}
              options={SCHEME_KIND_OPTIONS}
              onChange={(nextKind) => {
                setKind(nextKind);
                setPage(0);
              }}
            />
          </div>
          <div className="discard-filter-field">
            <span>适用练度</span>
            <ChoiceMenu
              size="sm"
              fullWidth
              ariaLabel="适用练度"
              value={tier}
              options={SCHEME_TIER_OPTIONS}
              onChange={(nextTier) => {
                setTier(nextTier);
                setPage(0);
              }}
            />
          </div>
          <span className="discard-help">共 {filtered.length} 个近半年已核验方案</span>
        </div>
        <p className="discard-help">
          二维码可直接扫码或保存图片，与崽记「+15
          满级整理」独立使用。点击「查看码内规则」可提前预览该二维码包含的全部中文规则条目。
        </p>
      </div>

      <div className="discard-scheme-grid" id={panelId} aria-label="博主方案列表">
        {filtered.slice(current * size, (current + 1) * size).map((entry) => (
          <CreatorSchemeCard key={entry.id} entry={entry} />
        ))}
      </div>

      {!filtered.length && (
        <p className="empty-reading">当前平台或筛选条件下暂无近半年已核验方案，请调整筛选条件。</p>
      )}

      <ListPagination
        className="pagination"
        total={filtered.length}
        page={current + 1}
        pageSize={size}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        onPageSizeChange={(next) => {
          if (next === 8 || next === 9 || next === 12) {
            setSize(next);
            setPage(0);
          }
        }}
        hideOnSinglePage
      />
    </section>
  );
}
