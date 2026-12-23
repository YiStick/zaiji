/** @file 通用「查看御魂 / 去提升」详情弹框：复用 DetailDialog 与 SoulPieceCard 展示 6 件配装、短板与胚子。 */
import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog } from '@zaiji/ui';
import type { SoulRecord } from '../../../shared/types/account-types';
import { SoulPieceCard } from '../../souls/display';
import { soulPosition } from '../../souls/souls';
import type { UpgradeAdvice } from '../model/upgrade-advisor-types';
import { LoadoutUpgradePane } from './LoadoutUpgradePane';
import { stampClassName } from './analysis-format';
import type { AnalysisStampTone } from './analysis-format';

/** 跳转御魂库定位待强胚子时的筛选载荷。 */
export interface SoulLibraryJumpTarget {
  readonly suitId?: string;
  readonly suitName?: string;
  readonly position?: number;
  readonly level?: number;
  readonly maxLevel?: number;
}

/** 跳转御魂计算器微调方案时的预设载荷。 */
export interface CalculatorJumpTarget {
  readonly targetId: string;
  readonly targetLabel: string;
  readonly suitId?: string | null;
  readonly focusKeys?: readonly string[];
}

/** 通用配装详情与「去提升」弹框入参。 */
export interface LoadoutDetailDrawerProps {
  readonly open: boolean;
  readonly title: string;
  readonly metricSummary?: string;
  readonly statusText?: string;
  readonly statusTone?: AnalysisStampTone;
  readonly note?: string | null;
  readonly pieces: readonly SoulRecord[];
  readonly advice?: UpgradeAdvice | null;
  readonly initialMode?: 'view' | 'upgrade';
  readonly digits?: number;
  readonly onClose: () => void;
  readonly onJumpToSouls?: (target: SoulLibraryJumpTarget) => void;
  readonly onJumpToCalculator?: (target: CalculatorJumpTarget) => void;
}

/** 构建 1~6 号位映射字典。@param pieces 御魂列表。@returns 号位映射。 */
function mapPiecesBySlot(pieces: readonly SoulRecord[]): Map<number, SoulRecord> {
  const bySlot = new Map<number, SoulRecord>();
  for (const piece of pieces) {
    const slot = soulPosition(piece.equipId);
    if (slot !== null && !bySlot.has(slot)) bySlot.set(slot, piece);
  }
  return bySlot;
}

/** 渲染通用 6 件配装明细与「去提升」瓶颈诊断弹框。@param props 弹框入参。@returns 原生模态弹框。 */
export function LoadoutDetailDrawer(props: LoadoutDetailDrawerProps) {
  const { open, title, metricSummary, statusText, statusTone, note, pieces, advice, digits } =
    props;
  const { onClose, onJumpToSouls, onJumpToCalculator } = props;
  const initialMode = props.initialMode ?? 'view';
  const [pane, setPane] = useState<'view' | 'upgrade'>(initialMode);

  useEffect(() => {
    if (open) setPane(initialMode);
  }, [open, initialMode, title]);

  const showUpgrade = pane === 'upgrade' && Boolean(advice);
  const bySlot = useMemo(() => mapPiecesBySlot(pieces), [pieces]);
  const weakSet = useMemo(() => new Set(advice?.weakestSlots ?? []), [advice]);
  const attrMap = useMemo(
    () => new Map((advice?.slotAttributions ?? []).map((item) => [item.position, item])),
    [advice],
  );
  const weakList = useMemo(
    () => (advice?.slotAttributions ?? []).filter((slot) => slot.isWeakest),
    [advice],
  );
  const toneClass = stampClassName(statusTone ?? 'neutral');

  const footer = (
    <>
      {onJumpToCalculator && advice && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            onJumpToCalculator({ targetId: advice.targetId, targetLabel: advice.targetLabel })
          }
        >
          带入御魂计算微调
        </Button>
      )}
      <Button size="sm" variant="primary" onClick={onClose}>
        完成
      </Button>
    </>
  );

  const tabBtn = (mode: 'view' | 'upgrade', text: string) => (
    <Button
      size="xs"
      variant="ghost"
      className={(mode === 'upgrade') === showUpgrade ? 'is-active' : ''}
      active={(mode === 'upgrade') === showUpgrade}
      onClick={() => setPane(mode)}
    >
      {text}
    </Button>
  );

  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      size="xl"
      closeLabel="关闭"
      className="sa-detail-dialog"
      footer={footer}
    >
      <div className="sa-dialog-stack">
        <div className="sa-toolbar-row">
          <div className="sa-pill-row">
            {metricSummary && <strong className="sa-num">{metricSummary}</strong>}
            {statusText && <span className={toneClass}>{statusText}</span>}
          </div>
          {advice && (
            <div className="sa-segmented" role="group" aria-label="详情视图切换">
              {tabBtn('view', '6 件配装')}
              {tabBtn('upgrade', `短板胚子 (${advice.embryos.length})`)}
            </div>
          )}
        </div>
        {note && <p className="sa-muted">{note}</p>}
        {advice && (
          <section className="sa-dialog-banner sa-dialog-alert" aria-label="短板诊断摘要">
            <strong>{`短板归因：${advice.summary}`}</strong>
            <div className="sa-pill-row">
              {weakList.map((slot) => (
                <span key={slot.position} className="sa-stamp sa-stamp--danger">
                  {slot.reason}
                </span>
              ))}
            </div>
          </section>
        )}
        {!showUpgrade && (
          <div className="sa-dialog-pieces">
            {[1, 2, 3, 4, 5, 6].map((slot) => {
              const isWeak = weakSet.has(slot);
              const attr = attrMap.get(slot);
              const hasRoll = attr?.currentUpgradeHits != null && attr.currentValidLegs != null;
              const roll = hasRoll
                ? `${attr.currentValidLegs}有效腿 + ${attr.currentUpgradeHits}手`
                : '缺记录';
              const summary = attr ? (
                <span className={isWeak ? 'sa-stamp sa-stamp--danger sa-num' : 'sa-stamp sa-num'}>
                  {isWeak ? `瓶颈 · ${roll}` : roll}
                </span>
              ) : undefined;
              return (
                <SoulPieceCard
                  key={slot}
                  soul={bySlot.get(slot)}
                  position={slot}
                  digits={digits}
                  inlineRolls
                  className={isWeak ? 'sa-piece-weak' : ''}
                  summary={summary}
                />
              );
            })}
          </div>
        )}
        {showUpgrade && advice && (
          <LoadoutUpgradePane advice={advice} digits={digits} onJumpToSouls={onJumpToSouls} />
        )}
      </div>
    </Dialog>
  );
}
