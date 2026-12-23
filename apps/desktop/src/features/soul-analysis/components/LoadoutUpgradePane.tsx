/** @file 详情抽屉「短板胚子」子视图：展示 0~14 级主属性与固有对口的待强化胚子及刷本指引。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { SoulIcon } from '../../souls/display';
import { formatSoulAttrs, soulDisplayIdentity } from '../../souls/souls';
import type { UpgradeAdvice } from '../model/upgrade-advisor-types';
import { EmbryoAttrTags } from './EmbryoAttrTags';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';

/** 「短板胚子」子视图入参。 */
export interface LoadoutUpgradePaneProps {
  /** 单套配装的短板诊断与胚子建议。 */
  readonly advice: UpgradeAdvice;
  /** 副属性小数显示精度。 */
  readonly digits?: number;
  /** 点击跳转御魂库定位该胚子。 */
  readonly onJumpToSouls?: (target: SoulLibraryJumpTarget) => void;
}

/** 渲染仓库 0~14 级高潜胚子列表与短板套装刷本指引。 */
export const LoadoutUpgradePane = memo(function LoadoutUpgradePane({
  advice,
  digits,
  onJumpToSouls,
}: LoadoutUpgradePaneProps) {
  return (
    <>
      <h3 className="section-title">仓库 0~14 级高潜胚子（按期望排序）</h3>
      {advice.embryos.length === 0 ? (
        <p className="sa-subcard sa-muted">
          仓库暂无主属性对口的 0~14 级高潜胚子，请参考下方刷本指引。
        </p>
      ) : (
        <div className="sa-embryo-list">
          {advice.embryos.map((em) => {
            const id = soulDisplayIdentity({ suitId: em.suitId, name: em.suitName });
            const attrs = formatSoulAttrs(em.soul.randomAttrs, digits ?? 2);
            return (
              <div key={em.uid} className="sa-embryo-row">
                <div className="sa-embryo-main">
                  <SoulIcon name={id.name} src={id.soulIcon} equipId={em.soul.equipId} />
                  <div className="sa-embryo-meta">
                    <div className="sa-pill-row">
                      <strong>{`${em.suitName} · ${em.position}号位 (+${em.level})`}</strong>
                      <EmbryoAttrTags
                        mainAttrLabel={em.mainAttrLabel}
                        innateAttrLabel={em.innateAttrLabel}
                        maxReachableHits={em.maxReachableHits}
                        hitsTone="info"
                      />
                    </div>
                    <span className="sa-muted">{`${em.reason} · ${attrs}`}</span>
                  </div>
                </div>
                {onJumpToSouls && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onJumpToSouls({
                        suitId: em.suitId,
                        suitName: em.suitName,
                        position: em.position,
                        level: em.level,
                      })
                    }
                  >
                    去御魂库
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {advice.dropHints.length > 0 && (
        <div className="sa-drop-grid" aria-label="短板套装刷本指引">
          {advice.dropHints.map((hint) => (
            <div key={hint.suitId} className="sa-subcard">
              <strong>{hint.suitName}</strong>
              <div className="sa-muted">{hint.summary}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
});
