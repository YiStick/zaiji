/**
 * @file 模式 A 左栏：本地阵容库搜索、分类筛选、新建/复制/删除与三大快捷导入入口。
 */
import { memo, useMemo, useState } from 'react';
import { Badge, Button, IconButton, Input } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { lineupRecommendations } from '../../lineup-recommendations/catalog';
import { LINEUP_CATEGORY_LABELS } from '../model/lineup-constants';
import type { LineupCategory, LineupDocument } from '../model/lineup-types';
import { resolveHeroDisplay, resolveRoleDisplay } from '../utils/lineup-display';

/** 左栏本地阵容库组件入参。 */
interface LineupLibrarySidebarProps {
  /** 本地阵容文档列表与当前选中编号。 */
  readonly documents: readonly LineupDocument[];
  readonly activeDocId: string;
  /** 选择、新建、复制、删除阵容的回调。 */
  readonly onSelectDoc: (docId: string) => void;
  readonly onNewDoc: () => void;
  readonly onDuplicateDoc: () => void;
  readonly onDeleteDoc: (docId: string) => void;
  /** 打开阵容码、账号预设、阵容推荐导入弹窗的回调。 */
  readonly onOpenCodeImport: () => void;
  readonly onOpenPresetImport: () => void;
  readonly onOpenRecommendationImport: () => void;
}

/** 左侧分类筛选选项。 */
const FILTER_TABS: ReadonlyArray<{ readonly id: 'all' | LineupCategory; readonly label: string }> =
  [
    { id: 'all', label: '全部' },
    { id: 'souls', label: '御魂' },
    { id: 'event', label: '活动爬塔' },
    { id: 'fengmo', label: '逢魔' },
    { id: 'pacts', label: '契灵' },
    { id: 'guild', label: '道馆' },
    { id: 'pvp', label: '斗技' },
    { id: 'custom', label: '自定义' },
  ];

/**
 * 渲染专业工作台左栏的本地阵容库及快捷导入区。
 * @param props 阵容列表及交互回调。
 * @returns 吸顶左栏面板。
 */
export const LineupLibrarySidebar = memo(function LineupLibrarySidebar({
  documents,
  activeDocId,
  onSelectDoc,
  onNewDoc,
  onDuplicateDoc,
  onDeleteDoc,
  onOpenCodeImport,
  onOpenPresetImport,
  onOpenRecommendationImport,
}: LineupLibrarySidebarProps) {
  /** query 为关键词输入，categoryFilter 为当前分类过滤。 */
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LineupCategory>('all');

  /** 按分类与关键词过滤阵容（支持匹配标题、分类及队内式神名）。 */
  const filteredDocs = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
      if (!trimmed) return true;
      const variant = doc.variants.find((v) => v.id === doc.activeVariantId) ?? doc.variants[0];
      const heroNames = variant.slots.map((slot) => resolveHeroDisplay(slot.heroId).name).join(' ');
      const haystack =
        `${doc.title} ${LINEUP_CATEGORY_LABELS[doc.category]} ${heroNames}`.toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [documents, categoryFilter, query]);

  return (
    <aside className="lc-col" aria-label="本地阵容库">
      <section className="lc-panel lc-lib-sticky">
        <div className="lc-panel-head">
          <h2>本地阵容库</h2>
          <div className="lc-lib-actions">
            <Button size="sm" variant="secondary" onClick={onNewDoc}>
              + 新建
            </Button>
            <Button size="sm" variant="secondary" onClick={onDuplicateDoc}>
              复制
            </Button>
          </div>
        </div>
        <Input
          type="search"
          controlSize="sm"
          aria-label="搜索本地阵容"
          placeholder="搜索阵容名 / 式神..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="lc-cat-chips" role="group" aria-label="阵容分类筛选">
          {FILTER_TABS.map((tab) => (
            <Button
              key={tab.id}
              size="xs"
              variant="ghost"
              className={`lc-cat-chip${categoryFilter === tab.id ? ' is-active' : ''}`}
              onClick={() => setCategoryFilter(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>
        <div className="lc-lib-list">
          {filteredDocs.length === 0 && (
            <div className="lc-lib-empty">未找到匹配阵容，可新建或清空筛选。</div>
          )}
          {filteredDocs.map((doc) => {
            const variant =
              doc.variants.find((v) => v.id === doc.activeVariantId) ?? doc.variants[0];
            const isActive = doc.id === activeDocId;
            const roleInfo = resolveRoleDisplay(variant.onmyoji.roleId);
            return (
              <div
                key={doc.id}
                className={`lc-lib-item${isActive ? ' is-active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDoc(doc.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectDoc(doc.id);
                  }
                }}
              >
                <div className="lc-lib-item-head">
                  <span className="lc-lib-item-title">{doc.title || '未命名阵容'}</span>
                  {documents.length > 1 && (
                    <IconButton
                      size="xs"
                      variant="ghost"
                      shape="default"
                      icon="close"
                      className="lc-lib-item-del"
                      label={`删除 ${doc.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteDoc(doc.id);
                      }}
                    />
                  )}
                </div>
                <div className="lc-lib-item-meta">
                  <span>
                    {LINEUP_CATEGORY_LABELS[doc.category]} · {doc.difficulty}★ ·{' '}
                    {doc.variants.length}档
                  </span>
                  {variant.officialShortCode && <Badge tone="brand">|TA|</Badge>}
                </div>
                <div className="lc-mini-avatars">
                  {variant.slots.map((slot) => {
                    const hero = resolveHeroDisplay(slot.heroId);
                    return hero.avatar ? (
                      <AssetImage
                        key={slot.id}
                        src={hero.avatar}
                        alt={hero.name}
                        width={22}
                        height={22}
                        className="lc-mini-avatar"
                      />
                    ) : null;
                  })}
                  <AssetImage
                    src={roleInfo.avatar}
                    alt={roleInfo.name}
                    width={22}
                    height={22}
                    className="lc-mini-avatar"
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="lc-import-stack">
          <div className="lc-import-title">快捷导入与联动入口</div>
          <Button size="sm" variant="primary" onClick={onOpenCodeImport}>
            读取阵容码（二维码 / |TA|）
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenPresetImport}>
            从当前账号「我的预设」导入
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenRecommendationImport}>
            从阵容推荐导入（{lineupRecommendations.length} 套）
          </Button>
        </div>
      </section>
    </aside>
  );
});
