/** @file 推荐卡片组合标题、一图流和两项操作，与游戏队伍预设共享成员基础组件。 */
import { useId } from 'react';
import { Button, CopyButton, SectionHeader } from '@zaiji/ui';
import { recommendationCategories } from '../data/categories';
import { recommendationMembers } from '../model/recommendation-members';
import type { LineupRecommendation } from '../model/recommendation-types';
import { RecommendationMembers } from './RecommendationMembers';
import { RecommendationNotes } from './RecommendationNotes';
import { RecommendationCredits } from './RecommendationCredits';

/** 卡片只接收原始资料与详情操作，不维护角色选择。 */
interface RecommendationCardProps {
  /** 已校验的原始资料。 */
  readonly entry: LineupRecommendation;
  /** 打开详情由页面统一维护。 */
  readonly onDetails: () => void;
}

/** 显示卡片。@param props 阵容与交互回调。@returns 主题一致的推荐卡片。 */
export function RecommendationCard({ entry, onDetails }: RecommendationCardProps) {
  /** titleId 关联卡片名称，category 为副本分组，members 保留原稿位置关系。 */
  const titleId = useId();
  const category = recommendationCategories.find((item) => item.id === entry.categoryId)?.title;
  const members = recommendationMembers(entry);
  return (
    <article className="recommendation-card" aria-labelledby={titleId}>
      <SectionHeader
        id={titleId}
        title={entry.title}
        level={3}
        size="card"
        eyebrow={`${category} · ${entry.difficulty} 星`}
      />
      <RecommendationMembers members={members} />
      <RecommendationNotes notes={entry.notes} clampLines={2} />
      {members.length > 6 && (
        <p className="recommendation-help">原稿列出超过五位式神，请在详情中核对替换关系。</p>
      )}
      <div className="recommendation-card-bottom">
        <RecommendationCredits
          originalAuthor={entry.originalAuthor}
          authorUrl={entry.authorUrl}
          curator={entry.curator}
          curatorUrl={entry.curatorUrl}
        />
        <footer className="recommendation-card-footer">
          <Button size="sm" variant="secondary" onClick={onDetails}>
            配置详情
          </Button>
          <CopyButton value={entry.schemeCode} label="复制阵容码" variant="primary" />
        </footer>
      </div>
    </article>
  );
}
