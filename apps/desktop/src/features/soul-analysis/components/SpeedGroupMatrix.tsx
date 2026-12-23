/** @file 板块一五大分组 42 张一速卡片矩阵，支持命中/抵抗/输出口径切换与点击下钻。 */
import { memo, useMemo } from 'react';
import { Button } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import { SPEED_GROUP_META } from '../model/speed-groups';
import type { SpeedGroupCategory, SpeedSetResult, SpeedSolveModes } from '../model/speed-types';
import { CompactSuitBadge } from './CompactSuitBadge';
import { formatSignedSpeed, stampClassName } from './analysis-format';

/** 一速卡片矩阵组件入参。 */
export interface SpeedGroupMatrixProps {
  /** 按五大分组归类的一速求解结果。 */
  readonly groups: Readonly<Record<SpeedGroupCategory, readonly SpeedSetResult[]>>;
  /** 当前口径配置（命中/抵抗/输出）。 */
  readonly modes: SpeedSolveModes;
  /** 切换分组口径回调。 */
  readonly onModesChange: (patch: Partial<SpeedSolveModes>) => void;
  /** 速度小数精度（默认 2 位）。 */
  readonly digits?: number;
  /** 套装关键词过滤文本。 */
  readonly searchQuery?: string;
  /** 点击任意卡片查看 6 件明细与提升建议。 */
  readonly onInspectItem: (item: SpeedSetResult) => void;
}

/** 分组内嵌口径切换器选项。 */
interface GroupToggleConfig {
  readonly ariaLabel: string;
  readonly activeValue: string;
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly onSelect: (value: string) => void;
}

/** 按分组返回对应的口径切换配置。@param category 分组标识。@param modes 当前口径。@param onModesChange 更新回调。@returns 切换配置或空值。 */
function groupToggleFor(
  category: SpeedGroupCategory,
  modes: SpeedSolveModes,
  onModesChange: (patch: Partial<SpeedSolveModes>) => void,
): GroupToggleConfig | null {
  if (category === 'hit') {
    return {
      ariaLabel: '命中套装一速口径',
      activeValue: modes.hitMode,
      options: [
        { value: 'slot4_hit', label: '4号位主命中' },
        { value: 'hit_150', label: '命中 ≥150%' },
      ],
      onSelect: (value) =>
        onModesChange({ hitMode: value === 'hit_150' ? 'hit_150' : 'slot4_hit' }),
    };
  }
  if (category === 'resist') {
    return {
      ariaLabel: '抵抗套装一速口径',
      activeValue: modes.resistMode,
      options: [
        { value: 'slot4_res', label: '4号位主抵抗' },
        { value: 'res_150', label: '抵抗 ≥150%' },
      ],
      onSelect: (value) =>
        onModesChange({ resistMode: value === 'res_150' ? 'res_150' : 'slot4_res' }),
    };
  }
  if (category === 'offense') {
    return {
      ariaLabel: '输出套装一速口径',
      activeValue: modes.offenseMode,
      options: [
        { value: 'pure_speed', label: '纯套装极速' },
        { value: 'full_crit', label: '满暴输出速' },
      ],
      onSelect: (value) =>
        onModesChange({ offenseMode: value === 'full_crit' ? 'full_crit' : 'pure_speed' }),
    };
  }
  return null;
}

/** 构造卡片副文案。@param item 单项结果。@returns 简明辅助说明。 */
function formatCardSubtitle(item: SpeedSetResult): string {
  if (item.status === 'incomplete') return item.note ?? '未成套或条件不足';
  if (item.extraStatLabel && item.extraStatValue !== null) {
    return `${item.extraStatLabel} ${formatDisplayNumber(item.extraStatValue * 100, 1)}%`;
  }
  if (item.resolvedSuitName && item.id === 'other-best-set') {
    return `命中：${item.resolvedSuitName}`;
  }
  if (item.weakestSlot !== null) {
    return `最慢：${item.weakestSlot} 号位`;
  }
  return item.note ?? '点击查看 6 件明细';
}

/** 构造卡片右上角状态标签。@param item 单项结果。@returns 标签文字或空值。 */
function cardTagText(item: SpeedSetResult): string | null {
  if (item.id.startsWith('scatter-')) return '组内独占';
  if (item.status === 'incomplete') return '未成套';
  if (item.gapToNextInteger !== null && item.gapToNextInteger <= 0.35) {
    return `差 ${formatDisplayNumber(item.gapToNextInteger, 2)}`;
  }
  return null;
}

/** 单张一速卡片（`React.memo` 隔离，避免筛选或切换其他分组口径时整批重渲染）。 */
const SpeedSetCard = memo(function SpeedSetCard({
  item,
  digits,
  onInspectItem,
}: {
  readonly item: SpeedSetResult;
  readonly digits: number;
  readonly onInspectItem: (item: SpeedSetResult) => void;
}) {
  const displaySuitId = item.resolvedSuitId ?? item.suitId;
  const tag = cardTagText(item);
  const speedText = item.soulSpeed !== null ? formatSignedSpeed(item.soulSpeed, digits) : '未成套';
  const cardClass =
    item.status === 'incomplete' ? 'sa-speed-card sa-speed-card--incomplete' : 'sa-speed-card';
  const tagTone = item.status === 'incomplete' ? 'danger' : 'info';

  return (
    <Button size="auto" variant="ghost" className={cardClass} onClick={() => onInspectItem(item)}>
      <div className="sa-speed-card-top">
        <CompactSuitBadge
          suitId={displaySuitId}
          suitName={item.resolvedSuitName ?? item.label}
          label={item.label}
          className="sa-speed-card-name"
          labelClassName="sa-speed-card-label"
        />
        {tag && <span className={stampClassName(tagTone)}>{tag}</span>}
      </div>
      <div className="sa-speed-card-val">{speedText}</div>
      <div className="sa-speed-card-sub sa-num">{formatCardSubtitle(item)}</div>
    </Button>
  );
});

/**
 * 渲染板块一五大分组 42 张一速卡片矩阵。
 * @param props 分组结果、口径开关、搜索词与卡片点击回调。
 * @returns 五大分组面板集合。
 */
export const SpeedGroupMatrix = memo(function SpeedGroupMatrix({
  groups,
  modes,
  onModesChange,
  digits = 2,
  searchQuery = '',
  onInspectItem,
}: SpeedGroupMatrixProps) {
  /** keyword 规范化筛选词，用于同时匹配卡片名与动态命中套装名。 */
  const keyword = searchQuery.trim();
  /** visibleGroups 缓存按关键词过滤后的非空分组，避免每次父组件重渲染重复过滤 42 项。 */
  const visibleGroups = useMemo(
    () =>
      SPEED_GROUP_META.map((meta) => {
        const rawItems = groups[meta.category] ?? [];
        const items = keyword
          ? rawItems.filter(
              (item) =>
                item.label.includes(keyword) || (item.resolvedSuitName?.includes(keyword) ?? false),
            )
          : rawItems;
        return { meta, items };
      }).filter((entry) => entry.items.length > 0),
    [groups, keyword],
  );

  return (
    <>
      {visibleGroups.map(({ meta, items }) => {
        const toggle = groupToggleFor(meta.category, modes, onModesChange);

        return (
          <section key={meta.category} className="sa-panel" aria-label={meta.title}>
            <header className="sa-speed-group-header">
              <div>
                <div className="sa-pill-row">
                  <h3>{meta.title}</h3>
                  <span className="sa-stamp sa-num">{items.length} 项</span>
                </div>
                <p className="sa-muted">{meta.description}</p>
              </div>
              {toggle && (
                <div className="sa-segmented" role="group" aria-label={toggle.ariaLabel}>
                  {toggle.options.map((option) => (
                    <Button
                      key={option.value}
                      size="xs"
                      variant="ghost"
                      className={toggle.activeValue === option.value ? 'is-active' : ''}
                      active={toggle.activeValue === option.value}
                      onClick={() => toggle.onSelect(option.value)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              )}
            </header>

            <div className="sa-speed-card-grid">
              {items.map((item) => (
                <SpeedSetCard
                  key={item.id}
                  item={item}
                  digits={digits}
                  onInspectItem={onInspectItem}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
});
