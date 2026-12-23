/** @file 板块三下半区右侧：选中雷达顶点详情、公开分段锚点、最弱槽位与可强胚子行动面板。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { RadarAxisResult, SuitRadarReport } from '../model/radar-types';
import { EmbryoAttrTags } from './EmbryoAttrTags';
import { RADAR_TIER_META, stampClassName } from './analysis-format';

/** 跳转御魂库定位待强胚子载荷，与通用详情抽屉保持结构一致。 */
export interface RadarSoulJumpTarget {
  /** 套装编号与名称。 */
  readonly suitId?: string;
  readonly suitName?: string;
  /** 目标号位（1~6）。 */
  readonly position?: number;
  /** 精准强化等级或最高强化等级过滤。 */
  readonly level?: number;
  readonly maxLevel?: number;
}

/** 顶点详情入参。 */
export interface RadarAxisDetailProps {
  /** 当前查看的套装报告。 */
  readonly suit: SuitRadarReport;
  /** 当前选中的雷达轴结果。 */
  readonly axis: RadarAxisResult;
  /** 数值显示精度。 */
  readonly digits?: number;
  /** 点击查看该顶点对应六件配装。 */
  readonly onInspectPieces?: (
    suit: SuitRadarReport,
    axis: RadarAxisResult,
    pieces: readonly SoulRecord[],
  ) => void;
  /** 跳转到御魂库筛选对应胚子或套装。 */
  readonly onJumpToSouls?: (target: RadarSoulJumpTarget) => void;
}

/**
 * 渲染单套装指定雷达顶点的详细物理数值、锚点刻度、弱槽归因与仓库可强胚子。
 * @param props 套装报告、选中轴结果与联动回调。
 * @returns 顶点详情面板节点。
 */
export const RadarAxisDetail = memo(function RadarAxisDetail({
  suit,
  axis,
  digits = 2,
  onInspectPieces,
  onJumpToSouls,
}: RadarAxisDetailProps) {
  const badge = RADAR_TIER_META[axis.tier];
  const { anchors } = axis;
  const anchorCells = [
    { label: '起步 25', value: anchors.starter },
    { label: '达标 60', value: anchors.pass },
    { label: '毕业 85', value: anchors.graduate },
    { label: '顶配 100', value: anchors.top },
  ];

  return (
    <div className="sa-radar-col sa-radar-detail-col">
      <div className="sa-subcard sa-radar-col">
        <div className="sa-toolbar-row">
          <strong>
            {suit.suitName} · {axis.label}
          </strong>
          <span className={stampClassName(badge.tone)}>{badge.text}</span>
        </div>

        {axis.status !== 'ok' || axis.rawValue === null || axis.score === null ? (
          <div className="sa-muted">
            {axis.statusReason ?? '当前条件不足，未计入账号短板排名。'}
          </div>
        ) : (
          <>
            <div className="sa-toolbar-row">
              <div className="sa-radar-big-val sa-num">
                {formatDisplayNumber(axis.rawValue, digits)}
                <span>{axis.unit}</span>
              </div>
              <div className="sa-pill-row">
                <span className="sa-stamp sa-num">
                  刻度 {axis.exceededTop ? '100+' : formatDisplayNumber(axis.score, 1)}
                </span>
                {axis.potentialDelta > 0 && axis.potentialScore !== null && (
                  <span className={stampClassName('info', true)}>
                    胚子潜力 +{formatDisplayNumber(axis.potentialDelta, 1)}
                  </span>
                )}
              </div>
            </div>

            <div className="sa-radar-anchors-grid">
              {anchorCells.map((cell) => (
                <div key={cell.label} className="sa-radar-anchor-cell">
                  <span className="sa-muted">{cell.label}</span>
                  <strong className="sa-num">
                    {formatDisplayNumber(cell.value, 0)}
                    {anchors.unit}
                  </strong>
                </div>
              ))}
            </div>
            <div className="sa-muted">{anchors.formulaNote}</div>
          </>
        )}

        <div className="sa-pill-row">
          <span className="sa-stamp sa-num">高收益成品 {axis.highScoreCount} 件</span>
          {axis.weakestSlot !== null && (
            <span className={stampClassName('warning', true)}>
              最弱槽位：{axis.weakestSlot} 号位
            </span>
          )}
        </div>

        <div className="sa-pill-row">
          {axis.pieces.length > 0 && onInspectPieces && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => onInspectPieces(suit, axis, axis.pieces)}
            >
              查看配装明细 ({axis.pieces.length}件)
            </Button>
          )}
          {onJumpToSouls && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                onJumpToSouls({
                  suitId: suit.suitId,
                  suitName: suit.suitName,
                  position: axis.weakestSlot ?? undefined,
                  maxLevel: 14,
                })
              }
            >
              去御魂库查待强胚子
            </Button>
          )}
        </div>
      </div>

      <div className="sa-subcard sa-radar-col">
        <div className="sa-toolbar-row">
          <strong>仓库可冲高潜胚子</strong>
          <span className="sa-muted sa-num">{axis.embryos.length} 件候选</span>
        </div>
        {axis.embryos.length === 0 ? (
          <div className="sa-muted">当前该套装暂无满足本维度高潜门槛的 0~14 级六星胚子。</div>
        ) : (
          <div className="sa-embryo-list">
            {axis.embryos.slice(0, 5).map((emb) => (
              <div key={emb.uid} className="sa-embryo-row">
                <div className="sa-embryo-meta">
                  <div className="sa-pill-row">
                    <strong className="sa-num">
                      {emb.position}号位 · +{emb.strongLevel}
                    </strong>
                    <EmbryoAttrTags
                      mainAttrLabel={emb.mainAttrLabel}
                      innateAttrLabel={emb.innateAttrLabel}
                    />
                  </div>
                  <span className="sa-muted sa-num">{emb.keyAttrSummary}</span>
                </div>
                {onJumpToSouls && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      onJumpToSouls({
                        suitId: emb.suitId,
                        suitName: emb.suitName,
                        position: emb.position,
                        level: emb.strongLevel,
                        maxLevel: 14,
                      })
                    }
                  >
                    定位
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
