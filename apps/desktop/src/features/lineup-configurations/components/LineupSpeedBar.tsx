/**
 * @file 共享自动配速顺序条组件（1速 → 5速 + 阴阳师），供专业工作台与沉浸一图流共同复用。
 */
import { Fragment, memo } from 'react';
import { Button } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { SpeedOrderItem, SpeedRelationRule } from '../model/lineup-types';
import { resolveHeroDisplay, resolveRoleDisplay } from '../utils/lineup-display';

/** 自动配速条组件入参。 */
interface LineupSpeedBarProps {
  /** 已排序的配速节点列表。 */
  readonly speedOrder: readonly SpeedOrderItem[];
  /** 跨成员配速/面板约束列表。 */
  readonly relations: readonly SpeedRelationRule[];
  /** 当前选中槽位标识。 */
  readonly selectedSlotId: string;
  /** 是否处于一图流纯净预览态（隐藏编辑提示）。 */
  readonly previewMode?: boolean;
  /** 点击配速节点选中对应槽位的回调。 */
  readonly onSelectSlot: (slotId: string) => void;
}

/** 格式化单节点速度范围文案。@param item 配速节点。@returns 速度显示。 */
function formatSpeedText(item: SpeedOrderItem): string {
  if (item.isOnmyoji) return `${item.sortSpeed} 固定`;
  if (item.minSpeed !== null && item.maxSpeed !== null) return `${item.minSpeed}~${item.maxSpeed}`;
  if (item.minSpeed !== null) return `≥${item.minSpeed}`;
  if (item.maxSpeed !== null) return `≤${item.maxSpeed}`;
  return `约 ${item.sortSpeed}`;
}

/** 计算配速节点标签文本。@param item 配速节点。@param idx 顺位索引。@param total 节点总数。@returns 中文顺位文案。 */
function formatRankLabel(item: SpeedOrderItem, idx: number, total: number): string {
  if (item.isOnmyoji) return '阴阳师';
  if (idx === total - 1) return '尾速';
  return `${idx + 1}速`;
}

/**
 * 渲染自动配速顺序条及跨成员约束标签。
 * @param props 配速节点、关系及点击回调。
 * @returns 配速面板。
 */
export const LineupSpeedBar = memo(function LineupSpeedBar({
  speedOrder,
  relations,
  selectedSlotId,
  previewMode = false,
  onSelectSlot,
}: LineupSpeedBarProps) {
  /** conflictCount 统计存在速度区间冲突的节点数。 */
  const conflictCount = speedOrder.filter((item) => item.hasConflict).length;
  return (
    <section className="lc-panel" aria-label="自动配速顺序条">
      <div className="lc-panel-head">
        <h3>
          自动配速顺序条（1速 → 5速 + 阴阳师）
          {!previewMode && <span className="lc-tag lc-tag--ext">崽记扩展 · 直通御魂计算</span>}
        </h3>
        <span className={`lc-tag ${conflictCount > 0 ? 'lc-tag--err' : 'lc-tag--native'}`}>
          {conflictCount > 0 ? `${conflictCount} 处配速区间冲突` : '配速顺序无冲突'}
        </span>
      </div>
      <div className="lc-speed-track">
        {speedOrder.map((item, idx) => {
          const avatar = item.isOnmyoji
            ? resolveRoleDisplay(item.entityId ?? 10).avatar
            : resolveHeroDisplay(item.entityId).avatar;
          const rankLabel = formatRankLabel(item, idx, speedOrder.length);
          const isSelected = !previewMode && selectedSlotId === item.slotId;
          return (
            <Fragment key={item.slotId}>
              {idx > 0 && (
                <span className="lc-speed-arrow" aria-hidden="true">
                  ›
                </span>
              )}
              <Button
                size="auto"
                variant="ghost"
                className={`lc-speed-node${item.isOnmyoji ? ' is-onmyoji' : ''}${isSelected ? ' is-selected' : ''}`}
                onClick={() => onSelectSlot(item.slotId)}
              >
                <span className="lc-speed-rank">{rankLabel}</span>
                {avatar && (
                  <AssetImage
                    src={avatar}
                    alt={item.label}
                    width={32}
                    height={32}
                    className="lc-speed-avatar"
                  />
                )}
                <span className="lc-speed-name">{item.label}</span>
                <span className="lc-speed-val lc-tabular">{formatSpeedText(item)}</span>
              </Button>
            </Fragment>
          );
        })}
      </div>
      {relations.length > 0 && (
        <div className="lc-relation-row">
          {relations.map((rule) => (
            <span key={rule.id} className="lc-tag lc-tag--accent">
              约束：{rule.label || `${rule.leftSlotId} ${rule.operator} ${rule.rightSlotId}`}
            </span>
          ))}
        </div>
      )}
    </section>
  );
});
