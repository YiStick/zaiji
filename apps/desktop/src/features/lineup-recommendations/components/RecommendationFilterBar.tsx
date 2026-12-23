/** @file 推荐资料筛选栏，只提交视图条件，不保存账号或用户配置。 */
import { Button, ChoiceMenu, Input } from '@zaiji/ui';
import type { ChoiceOption } from '@zaiji/ui';
import type { RecommendationFilters } from '../model/recommendation-types';

/** 阵容难度筛选下拉选项。 */
const DIFFICULTY_OPTIONS: readonly ChoiceOption[] = [
  { value: '0', label: '全部难度' },
  ...[1, 2, 3, 4, 5, 6].map((difficulty) => ({
    value: String(difficulty),
    label: `${difficulty} 星`,
  })),
];

/** 条件与由页面统一执行的更新操作。 */
interface RecommendationFilterBarProps {
  /** 当前条件、匹配数量及更新回调。 */
  readonly filters: RecommendationFilters;
  readonly count: number;
  readonly onChange: (filters: RecommendationFilters) => void;
}

/** 展示筛选。@param props 当前条件、数量及回调。@returns 分类、关键词和难度控件。 */
export function RecommendationFilterBar({
  filters,
  count,
  onChange,
}: RecommendationFilterBarProps) {
  /** 更新难度。@param value 界面提供的零至六星选项。@returns 无返回值。 */
  function handleDifficulty(value: string): void {
    /** difficulty 只允许整数选项，零表示全部。 */
    const difficulty = Number(value);
    if (Number.isInteger(difficulty) && difficulty >= 0 && difficulty <= 6)
      onChange({ ...filters, difficulty });
  }
  return (
    <section className="recommendation-filters" aria-label="阵容推荐筛选">
      <label className="recommendation-search">
        搜索阵容或式神
        <Input
          type="search"
          controlSize="sm"
          value={filters.query}
          placeholder="输入副本、式神或配置关键词"
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
        />
      </label>
      <div className="recommendation-field">
        <span>阵容难度</span>
        <ChoiceMenu
          size="sm"
          ariaLabel="阵容难度"
          value={String(filters.difficulty)}
          options={DIFFICULTY_OPTIONS}
          onChange={handleDifficulty}
        />
      </div>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => onChange({ query: '', category: '', difficulty: 0 })}
      >
        清空筛选
      </Button>
      <p role="status">共 {count} 套阵容</p>
    </section>
  );
}
