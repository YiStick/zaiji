/**
 * @file 复用式神和碎片的稀有度及联动筛选按钮。
 */
import { Button } from '@zaiji/ui';
import type { FragmentCategoryRow } from '../../assets/fragment-categories';
import {
  countFragmentPieces,
  countHeroCategory,
  fragmentCategories,
} from '../../assets/fragment-categories';

/** FragmentFilters 的输入与交互契约，各字段保留业务说明。 */
interface FragmentFiltersProps {
  /** 当前账号的式神或碎片记录。 */
  rows: FragmentCategoryRow[];
  /** 当前选择的分类。 */
  category: string;
  /** 分类改变时的回调。 */
  onSelect: (category: string) => void;
  /** 按式神种类计数，否则按碎片数量计数。 */
  heroes?: boolean;
  /** 式神实例是否完整读取。 */
  available?: boolean;
}

/**
 * 显示稀有度及联动筛选按钮。
 * @param props 分类数据、当前选项及选择回调。
 * @returns 筛选按钮组。
 */
export function FragmentFilters({
  rows,
  category,
  onSelect,
  heroes = false,
  available = true,
}: FragmentFiltersProps) {
  return (
    <div className="fragment-filters" aria-label={heroes ? '式神分类' : '式神碎片分类'}>
      {fragmentCategories.map((item) => {
        /** counts 是该分类的图鉴与持有统计。 */
        const counts = heroes ? countHeroCategory(rows, item, available) : null;
        return (
          <Button
            size="auto"
            variant="ghost"
            key={item}
            className={`fragment-filter ${heroes ? 'hero-filter' : ''} ${category === item ? 'active' : ''}`}
            active={category === item}
            onClick={() => onSelect(item)}
          >
            {item}{' '}
            {counts ? (
              <span className="hero-filter-counts">
                图鉴 {counts.catalog} · 持有 {counts.owned?.toLocaleString('zh-CN') ?? '未读取'}
              </span>
            ) : (
              <span>{countFragmentPieces(rows, item)} 片</span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
