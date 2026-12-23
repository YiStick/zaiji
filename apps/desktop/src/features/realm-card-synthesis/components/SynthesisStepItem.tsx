/** @file 单条合成顺序步骤卡片，展示三槽结界卡图标、合成目的、确定性预期结果与次数。 */
import { RealmCardIcon, RealmCardRecipeDisplay } from '@zaiji/game-assets';
import type { StarRange, SynthesisStep } from '../model/synthesis-plan';
import type { SynthesisTarget } from '../model/synthesis-preferences';
import { mapStepSlotsToRecipeData, SYNTHESIS_POOL_LABELS } from './game-synthesis-labels';
import { SynthesisGameReference } from './SynthesisGameReference';
import type { SynthesisGameMatches } from './SynthesisGameReference';

/** 单步合成卡片的展示输入。 */
interface SynthesisStepItemProps {
  /** 结构化的单步配方、槽位与确定性预期结果。 */
  readonly step: SynthesisStep;
  /** 主目标卡种，用于标明命中留用目标的图标与名称。 */
  readonly target: SynthesisTarget;
  /** 是否为首步，用于左侧主题强调与「建议先合」标签。 */
  readonly isFirst: boolean;
  /** 是否为无常规配方时的额外 4+4+4 试升一手。 */
  readonly isExtraTrial?: boolean;
  /** 导入的游戏方案核对；未导入或额外试升时为空。 */
  readonly game: SynthesisGameMatches | null;
  /** 对应 `game.steps` 的零起始索引。 */
  readonly gameIndex: number | null;
}

/** 格式化星级区间文字。@param range 最小与最大星级。@returns 单星或闭区间。 */
function formatHitRange(range: StarRange): string {
  return range[0] === range[1] ? `${range[0]} 星` : `${range[0]}–${range[1]} 星`;
}

/** 构造次数下方的辅助口径。@param step 当前步骤。@param isExtraTrial 是否额外试升。@returns 次数口径说明。 */
function formatTimesCaption(step: SynthesisStep, isExtraTrial: boolean): string {
  if (isExtraTrial) return '试升一手';
  if (step.stage === 'upgrade') {
    return step.maxTimes > step.times
      ? `建议先试 · 最多 ${step.maxTimes.toLocaleString('zh-CN')} 次`
      : '建议先试一手';
  }
  return '原库存可做';
}

/** 渲染合成顺序中的一步。@param props 步骤数据、高亮状态与游戏方案引用。@returns 图文步骤卡片。 */
export function SynthesisStepItem({
  step,
  target,
  isFirst,
  isExtraTrial = false,
  game,
  gameIndex,
}: SynthesisStepItemProps) {
  /** slotData 供共享三槽配方组件渲染，hasMultipleCandidates 控制底部展开全名单入口。 */
  const slotData = mapStepSlotsToRecipeData(step.slots);
  const hasMultipleCandidates = slotData.some((slot) => slot.candidateNames.length > 1);
  const primaryName = target === 'taiko' ? '太鼓' : '斗鱼';
  const otherName = target === 'taiko' ? '斗鱼' : '太鼓';
  const { targetHitRange, otherKeptHitRange } = step.expectation;
  const showFooter = hasMultipleCandidates || Boolean(game && gameIndex !== null);

  return (
    <li className="synthesis-step-card" data-first={isFirst}>
      <div className="synthesis-step-head">
        <div className="synthesis-step-identity">
          <span className="synthesis-step-order">第 {step.order} 步</span>
          {isFirst && <span className="synthesis-step-first-tag">建议先合</span>}
          <span className="synthesis-step-purpose-tag">{step.purposeLabel}</span>
          <span className="synthesis-row-note">{SYNTHESIS_POOL_LABELS[step.pool]}</span>
        </div>
        <div className="synthesis-step-times">
          <div className="synthesis-step-times-main">
            <strong>{step.times.toLocaleString('zh-CN')}</strong> 次
          </div>
          <span className="synthesis-step-times-sub">{formatTimesCaption(step, isExtraTrial)}</span>
        </div>
      </div>

      <div className="synthesis-step-body">
        <div className="synthesis-step-recipe">
          <RealmCardRecipeDisplay
            slots={slotData}
            label={`第 ${step.order} 步材料槽位`}
            variant="compact"
            showDetailsToggle={false}
          />
        </div>

        <span className="synthesis-step-flow-arrow" aria-hidden="true">
          →
        </span>

        <div className="synthesis-step-info synthesis-step-info--inline">
          <div className="synthesis-step-info-block">
            <span className="synthesis-step-info-label">合成目的</span>
            <p className="synthesis-step-info-text">{step.purposeDetail}</p>
          </div>
          <div className="synthesis-step-info-block">
            <span className="synthesis-step-info-label">预期结果</span>
            <p className="synthesis-step-info-text">{step.expectation.summary}</p>
            {(targetHitRange || otherKeptHitRange) && (
              <div className="synthesis-step-hits" aria-label="可能命中留用卡">
                {targetHitRange && (
                  <span className="synthesis-step-hit-chip">
                    <RealmCardIcon name={primaryName} star={targetHitRange[1]} size="sm" />
                    <span>
                      {formatHitRange(targetHitRange)}
                      {primaryName}
                    </span>
                  </span>
                )}
                {otherKeptHitRange && (
                  <span className="synthesis-step-hit-chip">
                    <RealmCardIcon name={otherName} star={otherKeptHitRange[1]} size="sm" />
                    <span>
                      {formatHitRange(otherKeptHitRange)}
                      {otherName}
                    </span>
                  </span>
                )}
              </div>
            )}
            <p className="synthesis-step-info-note">{step.expectation.note}</p>
          </div>
        </div>
      </div>

      {showFooter && (
        <div className="synthesis-step-foot">
          {hasMultipleCandidates ? (
            <details className="rc-slot-options">
              <summary>查看全部勾选卡种</summary>
              <dl>
                {slotData.map((slot, index) => {
                  /** owned 列出该槽当前有库存的具体卡种和张数，帮助快速核对材料。 */
                  const owned = step.slots[index]?.ownedTypes ?? [];
                  const ownedSummary =
                    owned.length > 0
                      ? `（有库存：${owned.map((item) => `${item.name}×${item.count}`).join('、')}）`
                      : '';
                  return (
                    <div key={`${slot.label}-${index}`}>
                      <dt>
                        {slot.label}（{slot.star} 星）
                      </dt>
                      <dd>
                        {slot.candidateNames.join('、') || '未勾选卡种'}
                        {ownedSummary}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          ) : (
            <span />
          )}
          {game && gameIndex !== null && (
            <div className="synthesis-step-match">
              游戏内：
              <SynthesisGameReference game={game} index={gameIndex} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
