/** @file v2 双色分层 +15 御魂候选卡片：头部双行含首领固有胶囊、等高属性面板与有效/歪强化四级对比。 */
import { memo } from 'react';
import { Button, Checkbox } from '@zaiji/ui';
import { SoulIcon } from '../../souls/display';
import {
  formatDiscardAttrVal,
  formatSubstatTag,
  resolveDiscardCardBadge,
  resolveDiscardCardTone,
  resolveInitialLegsText,
  resolveSubstatRowClass,
  splitMatchedLine,
} from '../model/discard-presentation';
import { discardGameStateNotes } from '../model/game-state-notes';
import type { RuleEvaluationRow } from '../model/rule-preset-engine';
import { SOUL_ATTR_LABELS } from '../model/rule-preset-types';
import '../styles/discard-card-attrs.css';
import '../styles/discard-card-v2.css';

/** DiscardSoulCard 组件的评估行、勾选与保留回调契约。 */
export interface DiscardSoulCardProps {
  readonly row: RuleEvaluationRow;
  readonly selected: boolean;
  readonly kept: boolean;
  readonly onSelect: (uid: string) => void;
  readonly onKeep: (uid: string) => void;
}

/**
 * 渲染单件 +15 御魂候选卡片：头部双行含首领固有胶囊、状态胶囊行、等高属性凹槽与贴底流派依据。
 * @param props 规则评估结果、选中与保留状态及稳定操作回调。
 * @returns 双色分层御魂卡片。
 */
export const DiscardSoulCard = memo(function DiscardSoulCard({
  row,
  selected,
  kept,
  onSelect,
  onKeep,
}: DiscardSoulCardProps) {
  const label = `第${row.order}件${row.setName}${row.position ?? '未知'}号位御魂`;
  const gameStates = discardGameStateNotes(row.soul);
  const iconSrc = row.suitId > 0 ? `/assets/souls/${row.suitId}.png` : undefined;
  const mainValue = row.mainAttr ? row.soul.baseAttrs?.[row.mainAttr] : undefined;
  const mainName = row.mainAttr ? (SOUL_ATTR_LABELS[row.mainAttr] ?? row.mainAttr) : '未知';
  const mainValText =
    typeof mainValue === 'number' && row.mainAttr
      ? formatDiscardAttrVal(row.mainAttr, mainValue)
      : '—';
  const tone = resolveDiscardCardTone(row, kept);
  const badgeText = resolveDiscardCardBadge(row, kept, tone);
  const legsText = resolveInitialLegsText(row.initialLegs);
  const matchedLine = splitMatchedLine(row);

  return (
    <article className={`discard-panel discard-soul discard-soul--${tone}`} aria-label={label}>
      <header className="discard-card-head">
        {row.status === 'candidate' && (
          <Checkbox
            className="discard-card-check"
            checked={selected}
            disabled={kept}
            onChange={() => onSelect(row.uid)}
            ariaLabel={`选择${label}`}
          />
        )}
        <SoulIcon name={row.setName} src={iconSrc} equipId={row.soul.equipId} />
        <div className="discard-card-title">
          <div className="discard-card-title-top">
            <h3 className="discard-card-name" title={row.setName}>
              {row.setName}
            </h3>
            <span className={`discard-severity-badge discard-severity-badge--${tone}`}>
              {badgeText}
            </span>
          </div>
          <div className="discard-card-meta-row">
            <p className="discard-card-meta">{row.position ?? '未知'}号位 · +15</p>
            {row.innateAttr && (
              <span
                className="discard-innate-pill"
                data-attr-row="innate"
                aria-label="首领固有属性"
              >
                <span className="discard-attr-kind discard-attr-kind--innate">固有</span>
                <span className="discard-innate-name">
                  {SOUL_ATTR_LABELS[row.innateAttr.key] ?? row.innateAttr.key}
                </span>
                <span className="discard-innate-val">
                  {formatDiscardAttrVal(row.innateAttr.key, row.innateAttr.value)}
                </span>
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="discard-status-row" aria-label="强化与游戏状态">
        <span className={`discard-metric-pill discard-metric-pill--${tone}`}>
          {legsText} · 有效强化 {row.effectiveUpgrades ?? 0}/{row.maxPossibleUpgrades ?? 5} 次
        </span>
        {gameStates.map((state) => (
          <span key={state} className="discard-state-tag">
            {state}
          </span>
        ))}
      </div>

      <section className="discard-attrs-panel" aria-label="御魂属性明细">
        <div className="discard-main-row" data-attr-row="main">
          <span className="discard-attr-kind discard-attr-kind--main">主</span>
          <span className="discard-main-name">{mainName}</span>
          <span className="discard-main-val">{mainValText}</span>
        </div>

        <ul className="discard-substat-list" aria-label="副属性明细">
          {row.substats.map((item) => (
            <li key={item.attrKey} className={resolveSubstatRowClass(item)}>
              <span className="discard-substat-name">
                {SOUL_ATTR_LABELS[item.attrKey] ?? item.attrKey}
              </span>
              <span className="discard-substat-val">
                {formatDiscardAttrVal(item.attrKey, item.value)}
              </span>
              <span className="discard-substat-tag">{formatSubstatTag(item)}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className={`discard-card-footer discard-card-footer--${tone}`}>
        <span className="discard-card-reason">
          <strong className="discard-card-flow">{matchedLine.heading}</strong> ·{' '}
          {matchedLine.reason}
        </span>
        {row.status === 'candidate' && (
          <Button
            size="xs"
            variant="secondary"
            className={`discard-keep-btn ${kept ? 'is-kept' : ''}`.trim()}
            onClick={() => onKeep(row.uid)}
          >
            {kept ? '取消保留' : '手动保留'}
          </Button>
        )}
      </footer>
    </article>
  );
});
