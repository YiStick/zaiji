/** @file 渲染「一键提升筛选」弹框内的单条 0~14 级待强化胚子卡片，含主属性、首领固有、分类标签与跳转按钮。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { SoulIcon } from '../../souls/display';
import { formatSoulAttrs, soulDisplayIdentity } from '../../souls/souls';
import type {
  GlobalUpgradeCategory,
  GlobalUpgradeFilterItem,
} from '../model/upgrade-advisor-types';
import { EmbryoAttrTags } from './EmbryoAttrTags';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';
import { stampClassName } from './analysis-format';

/** 单条胚子推荐卡片入参。 */
export interface GlobalUpgradeCardProps {
  /** 当前聚合胚子条目。 */
  readonly entry: GlobalUpgradeFilterItem;
  /** 所在主标签分类。 */
  readonly activeTab: GlobalUpgradeCategory;
  /** 点击跳转御魂库定位该胚子。 */
  readonly onJumpToSouls?: (target: SoulLibraryJumpTarget) => void;
}

/** 按杠杆倍数返回徽章样式类。@param count 惠及目标数量。@returns 印章 CSS 类名。 */
function leverageBadgeClass(count: number): string {
  if (count >= 3) return stampClassName('danger', true);
  if (count === 2) return stampClassName('warning', true);
  return stampClassName('info', true);
}

/** 按分类与标签内容返回高亮印章样式类。 */
function categoryTagClass(activeTab: GlobalUpgradeCategory, tag: string): string {
  if (activeTab === 'speed' && (tag.includes('冲头') || tag.includes('冲'))) {
    return stampClassName('danger');
  }
  if (activeTab === 'multiValid' && tag.includes('4有效')) {
    return stampClassName('warning');
  }
  return stampClassName('info');
}

/**
 * 渲染单颗待强胚子卡片，统一展示主属性、首领固有、0~5 手强化说明与精准跳转按钮。
 * @param props 胚子条目、所属分栏与跳转回调。
 * @returns 胚子卡片节点。
 */
export const GlobalUpgradeCard = memo(function GlobalUpgradeCard({
  entry,
  activeTab,
  onJumpToSouls,
}: GlobalUpgradeCardProps) {
  const { embryo } = entry;
  const identity = soulDisplayIdentity({
    suitId: embryo.suitId,
    name: embryo.suitName,
  });

  return (
    <article className="sa-embryo-row">
      <div className="sa-embryo-main">
        <SoulIcon name={identity.name} src={identity.soulIcon} equipId={embryo.soul.equipId} />
        <div className="sa-embryo-meta">
          <div className="sa-pill-row">
            <strong>
              {embryo.suitName} · {embryo.position} 号位（+{embryo.level}）
            </strong>
            <EmbryoAttrTags
              mainAttrLabel={embryo.mainAttrLabel}
              innateAttrLabel={embryo.innateAttrLabel}
              maxReachableHits={embryo.maxReachableHits}
              extra={
                <>
                  {entry.categoryTag && (
                    <span className={categoryTagClass(activeTab, entry.categoryTag)}>
                      {entry.categoryTag}
                    </span>
                  )}
                  {entry.leverageCount > 0 && (
                    <span className={leverageBadgeClass(entry.leverageCount)}>
                      惠及 {entry.leverageCount} 项
                    </span>
                  )}
                </>
              }
            />
          </div>
          <span className="sa-muted">{embryo.reason}</span>
          <span className="sa-muted">副属性：{formatSoulAttrs(embryo.soul.randomAttrs, 2)}</span>
          {entry.impactedTargets.length > 0 && (
            <div className="sa-pill-row">
              {entry.impactedTargets.slice(0, 4).map((target) => (
                <span key={target.targetId} className="sa-stamp">
                  {target.targetLabel}
                </span>
              ))}
              {entry.impactedTargets.length > 4 && (
                <span className="sa-muted sa-num">等 {entry.impactedTargets.length} 项</span>
              )}
            </div>
          )}
        </div>
      </div>

      {onJumpToSouls && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            onJumpToSouls({
              suitId: embryo.suitId,
              suitName: embryo.suitName,
              position: embryo.position,
              level: embryo.level,
              maxLevel: 14,
            })
          }
        >
          去御魂库强化
        </Button>
      )}
    </article>
  );
});
