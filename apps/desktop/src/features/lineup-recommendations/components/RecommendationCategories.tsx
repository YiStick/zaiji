/** @file 副本分类标签筛选，按钮提供按下状态及原生键盘路径，不伪装成独立页面。 */
import { FilterChip } from '@zaiji/ui';
import { recommendationCategories } from '../data/categories';
import type { RecommendationFilters } from '../model/recommendation-types';
import '../styles/recommendation-categories.css';

/** 分类选择与页面条件保持单一所有者。 */
interface RecommendationCategoriesProps {
  /** 当前条件，空分类表示全部阵容。 */
  readonly filters: RecommendationFilters;
  /** 更新完整条件，页面同时重置分页。 */
  readonly onChange: (filters: RecommendationFilters) => void;
}

/** 展示分类。@param props 当前条件与更新函数。@returns 可换行的分类标签组。 */
export function RecommendationCategories({ filters, onChange }: RecommendationCategoriesProps) {
  return (
    <div className="recommendation-categories" role="group" aria-label="副本分类">
      <FilterChip
        active={filters.category === ''}
        onToggle={() => onChange({ ...filters, category: '' })}
      >
        全部阵容
      </FilterChip>
      {recommendationCategories.map((category) => (
        <FilterChip
          key={category.id}
          active={filters.category === category.id}
          onToggle={() => onChange({ ...filters, category: category.id })}
        >
          {category.title}
        </FilterChip>
      ))}
    </div>
  );
}
