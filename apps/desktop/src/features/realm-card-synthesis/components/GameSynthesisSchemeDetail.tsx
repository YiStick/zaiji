/** @file 展开游戏配方的三个槽位，展示用途分类、预期合成结果、调序建议与可执行优化建议。 */
import { useId } from 'react';
import { RealmCardRecipeDisplay } from '@zaiji/game-assets';
import type { GameSynthesisAudit } from '../model/game-synthesis-audit';
import type { GameSynthesisScheme } from '../model/game-synthesis-code';
import type { GameSchemeAdvice } from '../model/game-synthesis-optimization';
import type { SynthesisStock } from '../model/synthesis-inventory';
import type { SynthesisPreferences } from '../model/synthesis-preferences';
import {
  GAME_SCHEME_ACTION_LABELS,
  mapGameSlotsToRecipeData,
  RECIPE_ROLE_LABELS,
  resolveGameSchemeDisplaySummary,
  SYNTHESIS_POOL_LABELS,
} from './game-synthesis-labels';
import { SynthesisRecipeFocus } from './SynthesisRecipeFocus';

/** 单条游戏方案和库存核对结果。 */
interface GameSynthesisSchemeDetailProps {
  /** 原游戏中的逻辑及顺序。 */
  readonly scheme: GameSynthesisScheme;
  /** 可使用次数及风险提示。 */
  readonly audit: GameSynthesisAudit;
  /** 当前库存下的处置建议，未读库存时为空。 */
  readonly advice: GameSchemeAdvice | null;
  /** 已读取的角色库存供候选图标选用。 */
  readonly stock: SynthesisStock | null;
  /** 当前合成偏好，无库存时仍用于推算留用预期。 */
  readonly preferences?: SynthesisPreferences;
}

/** 展示一个游戏方案。@param props 方案及其核对结果。@returns 三个槽位、用途预期和建议。 */
export function GameSynthesisSchemeDetail({
  scheme,
  audit,
  advice,
  stock,
  preferences,
}: GameSynthesisSchemeDetailProps) {
  /** titleId 标识当前选择的方案详情。 */
  const titleId = useId();
  /** available 表示独立估算，target 仅在需要变更老方案时展示。 */
  const { available, issues } = audit;
  const target = advice?.assigned?.targetSlots;
  const summary = resolveGameSchemeDisplaySummary(scheme, audit.pool, advice, preferences);
  const orderHint = advice?.orderHint ?? null;
  /** priority 标明现有方案的推荐位置；未排入时显示当前可采取的动作。 */
  const priority = advice?.assigned
    ? `对应推荐第 ${advice.assigned.order} 步`
    : GAME_SCHEME_ACTION_LABELS[advice?.action ?? 'review'];
  const showAdviceCard = Boolean(advice || issues.length > 0 || orderHint);

  return (
    <section className="synthesis-game-detail" aria-labelledby={titleId}>
      <SynthesisRecipeFocus
        titleId={titleId}
        priority={priority}
        title={scheme.name || '未命名方案'}
        countLabel="单条方案可合"
        count={available}
      >
        <RealmCardRecipeDisplay
          slots={mapGameSlotsToRecipeData(scheme.slots, stock)}
          label="原方案槽位"
          variant="detailed"
        />
        <div className="synthesis-step-info synthesis-game-summary">
          <div className="synthesis-step-info-block">
            <span className="synthesis-step-info-label">用途分类</span>
            <div className="synthesis-scheme-role-head">
              <span className="synthesis-step-purpose-tag" data-role={summary.role}>
                {RECIPE_ROLE_LABELS[summary.role]}
              </span>
              <span className="synthesis-row-note">{summary.purposeLabel}</span>
            </div>
            <p className="synthesis-step-info-text">{summary.purposeDetail}</p>
          </div>
          <div className="synthesis-step-info-block">
            <span className="synthesis-step-info-label">预期合成结果</span>
            <p className="synthesis-step-info-text">
              {summary.expectation
                ? summary.expectation.summary
                : '当前槽位混合了不同材料池或尚未完整勾选，核对同池后可判断卡种变化。'}
            </p>
            {summary.expectation?.note && (
              <p className="synthesis-step-info-note">{summary.expectation.note}</p>
            )}
          </div>
        </div>
        <div className="synthesis-focus-foot">
          <p>{available === null ? '读取库存后可估算次数。' : '按原方案估算，各方案共用库存。'}</p>
        </div>
      </SynthesisRecipeFocus>
      {showAdviceCard && (
        <div className="synthesis-advice" data-review={issues.length > 0 || Boolean(orderHint)}>
          <h3>{advice ? GAME_SCHEME_ACTION_LABELS[advice.action] : '勾选提示'}</h3>
          {advice && <p>{advice.reason}</p>}
          {orderHint && (
            <p className="synthesis-order-hint" role="note">
              <strong>调序建议：</strong>
              {orderHint}
            </p>
          )}
          {issues.length > 0 && (
            <ul>
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
          {target && advice?.assigned && (
            <div className="synthesis-target-slots">
              <p>目标槽位 · {SYNTHESIS_POOL_LABELS[advice.assigned.step.pool]}</p>
              <RealmCardRecipeDisplay
                slots={mapGameSlotsToRecipeData(target, stock, advice.assigned.step.stage)}
                label="目标槽位勾选"
                variant="detailed"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
