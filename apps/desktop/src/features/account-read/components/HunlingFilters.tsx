/** @file 提供契灵的品级、阴阳师／英杰和种类筛选，消费 @zaiji/ui ChoiceMenu 分组下拉。 */
import { ChoiceMenu, type ChoiceOption } from '@zaiji/ui';
import catalog from '../../../shared/catalog/data/contract-spirits.json';
import type { HunlingFilters as FilterValues } from '../../assets/hunling-filters';
import { markRole } from '../../assets/hunling-mark-icons';

/** HunlingFilters 的输入与交互契约，各字段保留业务说明。 */
interface HunlingFiltersProps {
  value: FilterValues;
  onChange: (value: FilterValues) => void;
}

/** 契灵品级分组筛选选项。 */
const QUALITY_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部品级' },
  { value: 'shiny', label: '绮彩', group: '外观' },
  { value: 'normal', label: '普通', group: '外观' },
  ...[6, 5, 4, 3, 2, 1].map((star) => ({
    value: `star-${star}`,
    label: `${star}星`,
    group: '星级',
  })),
];

/** 契灵阴阳师或英杰筛选选项。 */
const ROLE_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部阴阳师／英杰' },
  ...[1, 2, 3, 4, 5, 6].map((id) => ({
    value: String(id),
    label: markRole(id),
  })),
];

/** 契灵种类筛选选项。 */
const KIND_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部种类' },
  ...Object.entries(catalog)
    .filter(([id]) => Number(id) >= 100 && Number(id) <= 107)
    .map(([id, item]) => ({ value: id, label: item.name })),
];

/**
 * 展示三个可以组合使用的契灵筛选条件。
 * @param props 当前筛选条件及变更回调。
 * @returns 契灵筛选控件。
 */
export function HunlingFilters({ value, onChange }: HunlingFiltersProps) {
  return (
    <>
      <ChoiceMenu
        size="sm"
        ariaLabel="契灵品级筛选"
        value={value.quality}
        options={QUALITY_OPTIONS}
        onChange={(quality) => onChange({ ...value, quality })}
      />
      <ChoiceMenu
        size="sm"
        ariaLabel="契灵阴阳师或英杰筛选"
        value={value.role}
        options={ROLE_OPTIONS}
        onChange={(role) => onChange({ ...value, role })}
      />
      <ChoiceMenu
        size="sm"
        ariaLabel="契灵种类筛选"
        value={value.kind}
        options={KIND_OPTIONS}
        onChange={(kind) => onChange({ ...value, kind })}
      />
    </>
  );
}
