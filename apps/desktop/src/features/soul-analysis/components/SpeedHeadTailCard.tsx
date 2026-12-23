/** @file 板块一顶部「头 / 命中尾 / 抵抗尾（满速）」直出卡片：固定按初始带速 + 强化 5 手全中速展示计数、芯片清单与御魂详情弹框。 */
import { memo, useMemo, useState } from 'react';
import { Button, Dialog } from '@zaiji/ui';
import { SoulPieceCard } from '../../souls/display';
import type { HeadTailEntry, HeadTailSummary } from '../model/speed-types';
import { CompactSuitBadge } from './CompactSuitBadge';
import { formatSignedSpeed } from './analysis-format';
import '../styles/soul-analysis-headtail.css';

/** 头 / 命中尾 / 抵抗尾满速卡片入参。 */
export interface SpeedHeadTailCardProps {
  /** 固定按 5 手全中速归集的头、命中尾、抵抗尾清单（已按副速降序排列）。 */
  readonly summary: HeadTailSummary;
  /** 速度小数显示精度（默认 2 位）。 */
  readonly digits?: number;
}

/** 单个头尾分类的静态展示元数据。 */
interface HeadTailCategoryMeta {
  /** 对应 `HeadTailSummary` 的字段名。 */
  readonly key: keyof HeadTailSummary;
  /** 计数格短标题。 */
  readonly shortLabel: string;
  /** 芯片行左侧紧凑分类标签。 */
  readonly rowTag: string;
  /** 详情弹框完整分类标题。 */
  readonly fullLabel: string;
  /** 详情弹框口径说明。 */
  readonly description: string;
}

/** 点击类别或单个御魂芯片时弹框展示的目标状态。 */
interface HeadTailInspectState {
  /** 弹框主标题。 */
  readonly title: string;
  /** 弹框副说明。 */
  readonly subtitle: string;
  /** 需展示完整副属性的御魂条目列表。 */
  readonly entries: readonly HeadTailEntry[];
}

/** 满速头、命中尾、抵抗尾的固定顺序与展示文案。 */
const HEAD_TAIL_CATEGORIES: readonly HeadTailCategoryMeta[] = [
  {
    key: 'heads',
    shortLabel: '头（2速）',
    rowTag: '头',
    fullLabel: '满速头（2 号位主速）',
    description: '2 号位主属性速度 · 初始带速 + 强化 5 手全中速',
  },
  {
    key: 'hitTails',
    shortLabel: '命中尾',
    rowTag: '命中尾',
    fullLabel: '满速命中尾（4 号位主命中）',
    description: '4 号位主属性效果命中 · 初始带速 + 强化 5 手全中速',
  },
  {
    key: 'resistTails',
    shortLabel: '抵抗尾',
    rowTag: '抵抗尾',
    fullLabel: '满速抵抗尾（4 号位主抵抗）',
    description: '4 号位主属性效果抵抗 · 初始带速 + 强化 5 手全中速',
  },
];

/**
 * 渲染板块一顶部「头 / 命中尾 / 抵抗尾（满速）」直出 KPI 卡片及明细弹框。
 * @param props 满速头尾汇总与速度小数精度。
 * @returns 带高对比计数、全量御魂芯片与点击详情弹框的 KPI 卡片。
 */
export const SpeedHeadTailCard = memo(function SpeedHeadTailCard({
  summary,
  digits = 2,
}: SpeedHeadTailCardProps) {
  /** inspectState 保存当前打开的满速御魂详情弹框载荷，关闭时重置为 null。 */
  const [inspectState, setInspectState] = useState<HeadTailInspectState | null>(null);
  /** groups 将三类元数据与实际满速条目合并，便于统一渲染计数格与芯片行。 */
  const groups = useMemo(
    () =>
      HEAD_TAIL_CATEGORIES.map((category) => ({
        ...category,
        entries: summary[category.key],
      })),
    [summary],
  );
  /** totalCount 为三类满速头尾总件数，activeGroups 仅保留有御魂的分类行。 */
  const totalCount = useMemo(
    () => groups.reduce((sum, group) => sum + group.entries.length, 0),
    [groups],
  );
  const activeGroups = useMemo(() => groups.filter((group) => group.entries.length > 0), [groups]);

  return (
    <article className="sa-kpi-card sa-kpi-card--headtail" aria-label="头与命中抵抗满速概览">
      <div className="sa-toolbar-row">
        <h2 className="sa-kpi-title">头 / 命中尾 / 抵抗尾（满速）</h2>
        <span className="sa-stamp sa-stamp--info sa-num">{`5 手全中速 · 共 ${totalCount} 件`}</span>
      </div>

      <div className="sa-kpi-triple">
        {groups.map((group) => {
          const count = group.entries.length;
          const valClass =
            count > 0
              ? 'sa-kpi-mini-val sa-kpi-mini-val--hit'
              : 'sa-kpi-mini-val sa-kpi-mini-val--zero';
          return (
            <Button
              key={group.key}
              size="auto"
              variant="ghost"
              className="sa-kpi-mini"
              disabled={count === 0}
              aria-label={`查看${group.fullLabel}，共 ${count} 件`}
              onClick={() =>
                setInspectState({
                  title: `${group.fullLabel} · 共 ${count} 件`,
                  subtitle: group.description,
                  entries: group.entries,
                })
              }
            >
              <span className="sa-kpi-mini-label">{group.shortLabel}</span>
              <strong className={valClass}>{count}</strong>
            </Button>
          );
        })}
      </div>

      {activeGroups.length === 0 ? (
        <p className="sa-headtail-empty">当前暂无 5 手全中速头、命中尾或抵抗尾</p>
      ) : (
        <div className="sa-headtail-groups" aria-label="满速头尾与抵抗满速明细">
          {activeGroups.map((group) => (
            <div key={group.key} className="sa-headtail-row">
              <span className="sa-headtail-tag">{group.rowTag}</span>
              <div className="sa-headtail-chips">
                {group.entries.map((entry) => {
                  const speedText = formatSignedSpeed(entry.subSpeed, digits);
                  return (
                    <Button
                      key={entry.uid}
                      size="auto"
                      variant="ghost"
                      className="sa-headtail-chip"
                      title={`${group.shortLabel} · ${entry.suitName} ${speedText}`}
                      onClick={() =>
                        setInspectState({
                          title: `${group.shortLabel} · ${entry.suitName}`,
                          subtitle: `${group.description} · 副速 ${speedText}`,
                          entries: [entry],
                        })
                      }
                    >
                      <CompactSuitBadge
                        suitId={entry.suitId}
                        suitName={entry.suitName}
                        size="xs"
                        labelClassName="sa-headtail-chip-name"
                      />
                      <strong className="sa-headtail-chip-val sa-num">{speedText}</strong>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {inspectState && (
        <Dialog
          open
          title={inspectState.title}
          onClose={() => setInspectState(null)}
          size="xl"
          closeLabel="关闭"
          className="sa-detail-dialog"
          footer={
            <Button size="sm" variant="primary" onClick={() => setInspectState(null)}>
              完成
            </Button>
          }
        >
          <div className="sa-dialog-stack">
            <p className="sa-muted sa-num">{inspectState.subtitle}</p>
            <div className="sa-dialog-pieces">
              {inspectState.entries.map((entry) => (
                <SoulPieceCard
                  key={entry.uid}
                  soul={entry.soul}
                  position={entry.position}
                  digits={digits}
                  inlineRolls
                  summary={
                    <span className="sa-stamp sa-stamp--info sa-num">
                      {`副速 ${formatSignedSpeed(entry.subSpeed, digits)} · 满速`}
                    </span>
                  }
                />
              ))}
            </div>
          </div>
        </Dialog>
      )}
    </article>
  );
});
