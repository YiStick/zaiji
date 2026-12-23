/** @file 列表分类的吸顶筛选工具条（低高屏自动退回静态流）与查询控件。 */
import { ChoiceMenu, FilterToolbar, Input, type ChoiceOption } from '@zaiji/ui';
import { NumberPrecisionControl } from '../../../shared/components/NumberPrecisionControl';
import { defaultHunlingFilters } from '../../assets/hunling-filters';
import { matchesSoulAttribute, soulAttributeOptions } from '../model/soul-attribute-filter';
import { description } from '../model/view-config';
import type { DataPanelProps } from './data-panel-types';
import { HunlingFilters } from './HunlingFilters';
import { SoulFilters } from './SoulFilters';

/** 资源状态筛选选项。 */
const RESOURCE_FILTER_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部资源' },
  { value: 'held', label: '数量大于零' },
  { value: 'zero', label: '数量为零' },
  { value: 'unknown', label: '名称未识别' },
];

/** 御魂套装属性筛选选项。 */
const SOUL_ATTR_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部属性' },
  ...soulAttributeOptions.map(([key, name]) => ({ value: key, label: name })),
  { value: 'boss', label: '单件属性（首领御魂）' },
];

/** 御魂位置筛选选项。 */
const SOUL_POS_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部位置' },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: `${n}号位`, label: `${n}号位` })),
  { value: '特殊/未识别', label: '特殊/未识别' },
];

/** 展示并更新吸顶筛选条件。@param props 列表状态及操作。@returns 吸顶筛选工具栏。 */
export function DatasetFilters({
  tab,
  lists,
  setPage,
  setQuery,
  setPosition,
  position,
  soulLevel,
  setSoulLevel,
  soulSuit,
  setSoulSuit,
  soulAttribute,
  setSoulAttribute,
  resourceFilter,
  setResourceFilter,
  hunlingFilters,
  setHunlingFilters,
  query,
}: DataPanelProps) {
  const hasActiveFilters =
    Boolean(query?.trim()) ||
    (position !== undefined && position !== 'all') ||
    (soulLevel !== undefined && soulLevel !== 'all') ||
    (soulSuit !== undefined && soulSuit !== 'all') ||
    (soulAttribute !== undefined && soulAttribute !== 'all') ||
    (resourceFilter !== undefined && resourceFilter !== 'all');

  function handleReset(): void {
    setQuery?.('');
    setPosition?.('all');
    setSoulLevel?.('all');
    setSoulSuit?.('all');
    setSoulAttribute?.('all');
    setResourceFilter?.('all');
    setHunlingFilters?.(defaultHunlingFilters);
    setPage?.(0);
  }

  return (
    <FilterToolbar
      className={`dataset-tools ${tab === 'hunlings' || tab === 'souls' ? 'hunling-tools' : ''}`}
      hasActiveFilters={hasActiveFilters}
      onReset={handleReset}
      trailing={<p className="dataset-desc">{description[tab]}</p>}
      filters={
        <div className="filters">
          {tab === 'souls' && <NumberPrecisionControl />}
          {tab === 'hunlings' && (
            <HunlingFilters
              value={hunlingFilters}
              onChange={(value) => {
                setHunlingFilters(value);
                setPage(0);
              }}
            />
          )}
          {tab === 'items' && (
            <ChoiceMenu
              size="sm"
              ariaLabel="资源状态筛选"
              value={resourceFilter}
              options={RESOURCE_FILTER_OPTIONS}
              onChange={(value) => {
                setResourceFilter(value);
                setPage(0);
              }}
            />
          )}
          {tab === 'souls' && (
            <ChoiceMenu
              size="sm"
              ariaLabel="御魂套装属性筛选"
              value={soulAttribute}
              options={SOUL_ATTR_OPTIONS}
              onChange={(value) => {
                setSoulAttribute(value);
                setSoulSuit('all');
                setPage(0);
              }}
            />
          )}
          {tab === 'souls' && (
            <SoulFilters
              rows={(lists?.souls ?? []).filter((row) => matchesSoulAttribute(row, soulAttribute))}
              level={soulLevel}
              suit={soulSuit}
              onLevel={(value) => {
                setSoulLevel(value);
                setPage(0);
              }}
              onSuit={(value) => {
                setSoulSuit(value);
                setPage(0);
              }}
            />
          )}
          {tab === 'souls' && (
            <ChoiceMenu
              size="sm"
              ariaLabel="御魂位置筛选"
              value={position}
              options={SOUL_POS_OPTIONS}
              onChange={(value) => {
                setPosition(value);
                setPage(0);
              }}
            />
          )}
          <Input
            controlSize="sm"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            aria-label="筛选数据"
            placeholder={tab === 'items' ? '搜索名称' : '搜索名称或编号'}
          />
        </div>
      }
    />
  );
}
