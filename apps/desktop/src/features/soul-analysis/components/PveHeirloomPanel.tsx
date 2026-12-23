/** @file 渲染「首领输出御魂传家宝」与「普通输出御魂传家宝」汇总卡片及明细弹框。 */
import { useState } from 'react';
import { Button, Dialog } from '@zaiji/ui';
import { SoulPieceCard } from '../../souls/display';
import type { PveHeirloomCategorySummary, PveHeirloomReport } from '../model/pve-heirloom';

/** 传家宝面板入参。 */
export interface PveHeirloomPanelProps {
  /** 首领与普通输出传家宝聚合报告。 */
  readonly report: PveHeirloomReport | null;
  /** 数字展示小数位。 */
  readonly digits?: number;
}

/** 口径切换类型：无速纯输出全中 vs 带速输出全中。 */
type HeirloomMode = 'noSpeed' | 'withSpeed';

/** 弹框选中的查看上下文。 */
interface DialogSelection {
  /** 弹窗标题。 */
  readonly title: string;
  /** 所属大类摘要。 */
  readonly summary: PveHeirloomCategorySummary;
  /** 可选按套装编号过滤。 */
  readonly suitId: string | null;
}

/** 渲染单一大类传家宝统计卡（首领输出或普通输出）。 */
function HeirloomCategoryCard({
  title,
  subtitle,
  summary,
  mode,
  onOpen,
}: {
  readonly title: string;
  readonly subtitle: string;
  readonly summary: PveHeirloomCategorySummary;
  readonly mode: HeirloomMode;
  readonly onOpen: (suitId: string | null) => void;
}) {
  const total = mode === 'noSpeed' ? summary.totalNoSpeed : summary.totalWithSpeed;
  const rolls = mode === 'noSpeed' ? summary.noSpeedByRolls : summary.withSpeedByRolls;
  const activeSuits = summary.bySuit.filter((item) =>
    mode === 'noSpeed' ? item.noSpeedCount > 0 : item.withSpeedCount > 0,
  );
  const insufficientTotal = summary.insufficientRollCount + summary.insufficientInnateCount;

  return (
    <article className="sa-subcard pve-stack">
      <div className="pve-cell-top">
        <div>
          <h4>{title}</h4>
          <p className="sa-muted">{subtitle}</p>
        </div>
        <Button size="sm" variant="secondary" disabled={total === 0} onClick={() => onOpen(null)}>
          查看明细（{total}）
        </Button>
      </div>

      <div className="sa-pill-row sa-num">
        <span className="sa-stamp sa-stamp--success">总计 {total} 件</span>
        <span className="sa-stamp sa-stamp--info">4腿+5手 {rolls.nine}</span>
        <span className="sa-stamp">3腿+5手 {rolls.eight}</span>
        <span className="sa-stamp">2腿+5手 {rolls.seven}</span>
      </div>

      {activeSuits.length > 0 ? (
        <div className="sa-pill-row">
          {activeSuits.map((suit) => {
            const count = mode === 'noSpeed' ? suit.noSpeedCount : suit.withSpeedCount;
            return (
              <Button
                key={suit.suitId}
                size="xs"
                variant="ghost"
                className="pve-mini-btn sa-num"
                onClick={() => onOpen(suit.suitId)}
              >
                {suit.suitName} · {count}
              </Button>
            );
          })}
        </div>
      ) : (
        <p className="sa-muted">当前口径下暂无全命中有效输出属性的传家宝御魂。</p>
      )}

      {insufficientTotal > 0 && (
        <p className="sa-muted sa-num">
          资料不足提示：跳过 {summary.insufficientInnateCount} 件缺首领固有、
          {summary.insufficientRollCount} 件缺强化记录（rattr）的御魂，未计入传家宝。
        </p>
      )}
    </article>
  );
}

/**
 * 展示六星 +15 首领输出与普通输出传家宝汇总，并支持弹窗查看具体 SoulPieceCard。
 * @param props 传家宝报告与数字精度。
 * @returns 传家宝区块与明细弹窗。
 */
export function PveHeirloomPanel({ report, digits = 2 }: PveHeirloomPanelProps) {
  const [mode, setMode] = useState<HeirloomMode>('withSpeed');
  const [dialog, setDialog] = useState<DialogSelection | null>(null);

  if (!report) return null;

  const dialogEntries = dialog
    ? dialog.summary.entries.filter((entry) => {
        if (dialog.suitId && entry.suitId !== dialog.suitId) return false;
        return mode === 'noSpeed' ? entry.matchNoSpeed : entry.matchWithSpeed;
      })
    : [];

  return (
    <section className="sa-panel pve-stack" aria-label="输出御魂传家宝">
      <div className="sa-toolbar-row">
        <div>
          <h3>输出御魂传家宝（六星 +15 全命中有效输出副属性）</h3>
          <p className="sa-muted">
            带速全中要求全部词条为攻/暴/爆/速（2~4 腿 + 强化 5
            手全中）；无速纯输出全中要求初始含有效腿且强化 5 手全中攻/暴/爆（最高 3 有效腿 + 5 手）
          </p>
        </div>
        <div className="sa-segmented" role="group" aria-label="传家宝统计口径">
          <Button
            size="xs"
            variant="ghost"
            className={mode === 'withSpeed' ? 'is-active' : ''}
            active={mode === 'withSpeed'}
            onClick={() => setMode('withSpeed')}
          >
            带速输出全中（攻暴爆速）
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={mode === 'noSpeed' ? 'is-active' : ''}
            active={mode === 'noSpeed'}
            onClick={() => setMode('noSpeed')}
          >
            无速纯输出全中（攻暴爆）
          </Button>
        </div>
      </div>

      <div className="pve-heirloom-grid">
        <HeirloomCategoryCard
          title="首领输出御魂传家宝"
          subtitle="荒骷髅 / 歌伎 / 土蜘蛛 / 地震鲶 / 天羽羽斩 / 八咫镜（有效攻/暴固有）"
          summary={report.bossOutput}
          mode={mode}
          onOpen={(suitId) =>
            setDialog({ title: '首领输出御魂传家宝明细', summary: report.bossOutput, suitId })
          }
        />
        <HeirloomCategoryCard
          title="普通输出御魂传家宝"
          subtitle="13 套主流 PVE 输出四件套（含片叶之苇）"
          summary={report.normalOutput}
          mode={mode}
          onOpen={(suitId) =>
            setDialog({ title: '普通输出御魂传家宝明细', summary: report.normalOutput, suitId })
          }
        />
      </div>

      {dialog && (
        <Dialog
          open
          title={`${dialog.title}（${dialogEntries.length} 件）`}
          size="xl"
          closeLabel="关闭"
          className="sa-detail-dialog"
          onClose={() => setDialog(null)}
        >
          <div className="sa-dialog-pieces">
            {dialogEntries.map((entry, idx) => (
              <SoulPieceCard
                key={String(entry.soul.uid ?? `${entry.suitId}-${entry.position}-${idx}`)}
                soul={entry.soul}
                digits={digits}
                inlineRolls
                summary={
                  <div className="sa-pill-row">
                    <span className="sa-stamp sa-stamp--success sa-num">
                      {mode === 'noSpeed'
                        ? `${entry.initialNoSpeedLegs}有效腿 · 强化5手全中`
                        : `${entry.initialLegs}腿 · 强化5手全中`}
                    </span>
                    <span className="sa-stamp">
                      {mode === 'noSpeed' ? '无速纯输出' : '带速全输出'}
                    </span>
                  </div>
                }
              />
            ))}
          </div>
        </Dialog>
      )}
    </section>
  );
}
