/** @file v2 双色分层 +15 御魂候选卡片：防断字头部、统一属性面板（主属性/首领固有暖金高亮/副属性）与底部流派依据。 */
import { memo } from 'react';
import { Button, Checkbox } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import { SoulIcon } from '../../souls/display';
import { discardAttributeDigits } from '../model/discard-presentation';
import { discardGameStateNotes } from '../model/game-state-notes';
import type { RuleEvaluationRow } from '../model/rule-preset-engine';
import { SOUL_ATTR_LABELS } from '../model/rule-preset-types';
import '../styles/discard-card-attrs.css';
import '../styles/discard-card-v2.css';

/** 卡片视觉语义分档。 */
type DiscardCardTone = 'keep' | 'strong' | 'moderate' | 'redundancy';

/** 百分比展示的御魂属性字段集合。 */
const percentKeys = new Set([
  'attackAdditionRate',
  'defenseAdditionRate',
  'maxHpAdditionRate',
  'critRateAdditionVal',
  'critPowerAdditionVal',
  'debuffEnhance',
  'debuffResist',
]);

/** 格式化单条属性数值（固定最多 2 位小数，不改动原始精度）。@param key 字段键。@param value 数值。@returns 展示文本。 */
function formatAttrVal(key: string, value: number): string {
  const percent = percentKeys.has(key);
  return `+${formatDisplayNumber(percent ? value * 100 : value, discardAttributeDigits)}${percent ? '%' : ''}`;
}

/** 映射卡片视觉档位，避免嵌套三元表达式。 */
function resolveCardTone(row: RuleEvaluationRow, kept: boolean): DiscardCardTone {
  if (kept || row.status === 'keep') return 'keep';
  if (row.discardCategory === 'redundancy') return 'redundancy';
  if (row.discardCategory === 'moderate') return 'moderate';
  return 'strong';
}

/** 映射卡片右上角分级徽章文案。 */
function resolveCardBadge(row: RuleEvaluationRow, kept: boolean, tone: DiscardCardTone): string {
  if (kept) return '手动保留';
  if (row.status === 'keep') return '规则保留';
  if (tone === 'redundancy') return '轻度建议弃置 · 同款冗余';
  if (tone === 'moderate') return '一般建议弃置';
  return '强烈建议弃置';
}

/** 映射初始腿数中文说明。 */
function resolveInitialLegsText(initialLegs: number | null): string {
  if (initialLegs === 2) return '2腿双瘸腿';
  if (initialLegs === 3) return '3腿单瘸腿';
  if (initialLegs === 4) return '满4腿';
  return '腿数未知';
}

/** 格式化单条副属性的有效/歪强化徽标文案（去掉方括号，配合紧凑微标签样式展示）。 */
function formatSubstatTag(item: RuleEvaluationRow['substats'][number]): string {
  if (item.isEffective) {
    return item.upgradeCount > 0 ? `有效 +${item.upgradeCount}次` : '初始有效';
  }
  return item.upgradeCount > 0 ? `歪 +${item.upgradeCount}次` : '歪';
}

/** 拆分卡片底部流派前缀与判定原因，方便层次化着色展示。@param row 评估结果。@returns 流派前缀与原因明细。 */
function splitMatchedLine(row: RuleEvaluationRow): { heading: string; reason: string } {
  const flowName = row.bestArchetype
    ? `${row.bestArchetype} ${row.bestArchetypeName ?? row.bestGroupName ?? ''}`.trim()
    : (row.bestGroupName ?? '无匹配流派');
  const heroPart = row.bestHeroes.length > 0 ? `（${row.bestHeroes.slice(0, 2).join(' / ')}）` : '';
  return {
    heading: `${flowName}${heroPart}`,
    reason: row.failReason ?? row.protectionReason ?? '已达保留线',
  };
}

/** DiscardSoulCard 组件的评估行、勾选与保留回调契约。 */
export interface DiscardSoulCardProps {
  readonly row: RuleEvaluationRow;
  readonly selected: boolean;
  readonly kept: boolean;
  readonly onSelect: (uid: string) => void;
  readonly onKeep: (uid: string) => void;
}

/**
 * 渲染单件 +15 御魂候选卡片：清爽双行头部、状态胶囊行、统一主/固有/副属性面板与贴底流派依据。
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
    typeof mainValue === 'number' && row.mainAttr ? formatAttrVal(row.mainAttr, mainValue) : '—';
  const tone = resolveCardTone(row, kept);
  const badgeText = resolveCardBadge(row, kept, tone);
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
          <h3 className="discard-card-name" title={row.setName}>
            {row.setName}
          </h3>
          <p className="discard-card-meta">{row.position ?? '未知'}号位 · +15</p>
        </div>
        <span className={`discard-severity-badge discard-severity-badge--${tone}`}>
          {badgeText}
        </span>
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

        {row.innateAttr && (
          <div className="discard-innate-row" data-attr-row="innate" aria-label="首领固有属性">
            <span className="discard-attr-kind discard-attr-kind--innate">固有</span>
            <span className="discard-innate-name">
              {SOUL_ATTR_LABELS[row.innateAttr.key] ?? row.innateAttr.key}
            </span>
            <span className="discard-innate-val">
              {formatAttrVal(row.innateAttr.key, row.innateAttr.value)}
            </span>
          </div>
        )}

        <ul className="discard-substat-list" aria-label="副属性明细">
          {row.substats.map((item) => (
            <li
              key={item.attrKey}
              className={`discard-substat-row ${item.isEffective ? 'discard-substat-row--effective' : 'discard-substat-row--wasted'}`}
            >
              <span className="discard-substat-name">
                {SOUL_ATTR_LABELS[item.attrKey] ?? item.attrKey}
              </span>
              <span className="discard-substat-val">{formatAttrVal(item.attrKey, item.value)}</span>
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
