/** @file 库存推荐直接展示图文合成顺序，并将合成模拟与试算收进默认折叠区块。 */
import { useId, useMemo, useState } from 'react';
import { Checkbox, SectionHeader } from '@zaiji/ui';
import {
  canAddSynthesisTrial,
  nextSimulationMove,
  synthesisSimulationPolicy,
} from '../model/simulation-state';
import type { SynthesisSimulationRequest } from '../model/simulation-types';
import type { SynthesisStock } from '../model/synthesis-inventory';
import { buildSynthesisStep } from '../model/synthesis-plan';
import type { SynthesisPlan, SynthesisStep } from '../model/synthesis-plan';
import { keepsFourStar } from '../model/synthesis-preferences';
import type { SynthesisGameMatches } from './SynthesisGameReference';
import { SynthesisSimulationPanel } from './SynthesisSimulationPanel';
import { SynthesisStepItem } from './SynthesisStepItem';

/** 同一角色库存及其结构化合成排单。 */
interface RealmCardStockPlanProps {
  /** 决定各槽的代表图标和当前有库存明细。 */
  readonly stock: SynthesisStock;
  /** 本批有序步骤、总次数与余料。 */
  readonly plan: SynthesisPlan;
  /** 将步骤关联到已导入游戏方案，未导入时为空。 */
  readonly game: SynthesisGameMatches | null;
  /** 隐藏面板时释放后台模拟线程。 */
  readonly active: boolean;
}

/** 汇总按表投料后剩余的高星材料文字。@param plan 本批排单。@returns 逗号分隔的余料清单，无余料时为空串。 */
function formatReserveSummary(plan: SynthesisPlan): string {
  /** variant 与 taiyin 分别统计四至六星余料。 */
  const { variant, taiyin } = plan.remaining;
  const entries = [
    { label: '六星非太阴', count: variant[6] },
    { label: '六星太阴', count: taiyin[6] },
    { label: '五星非太阴', count: variant[5] },
    { label: '五星太阴', count: taiyin[5] },
    { label: '四星非太阴', count: variant[4] },
    { label: '四星太阴', count: taiyin[4] },
  ];
  return entries
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${count.toLocaleString('zh-CN')} 张${label}`)
    .join('、');
}

/** 展示直出合成顺序与折叠模拟。@param props 当前角色库存、排单和方案核对。@returns 库存推荐视图。 */
export function RealmCardStockPlan({ stock, plan, game, active }: RealmCardStockPlanProps) {
  /** tryUpgrade 是本轮试算开关，允许在无常规步骤时额外试一手 4+4+4 太阴。 */
  const [tryUpgrade, setTryUpgrade] = useState(false);
  const canTryUpgrade = canAddSynthesisTrial(stock, plan.steps);
  const includeTrial = canTryUpgrade && tryUpgrade;
  /** request 只传汇总库存与计划，避免在 Worker 间复制多余引用。 */
  const request = useMemo<SynthesisSimulationRequest>(
    () => ({
      stock: { variant: stock.variant, taiyin: stock.taiyin },
      plan,
      tryUpgrade: includeTrial,
    }),
    [stock, plan, includeTrial],
  );
  /** extraStep 仅在原库存无可排步骤且用户勾选试升时补入单步展示。 */
  const extraStep = useMemo<SynthesisStep | null>(() => {
    if (plan.steps.length > 0 || !includeTrial) return null;
    const move = nextSimulationMove(
      { stock: request.stock, trialCursor: 0 },
      synthesisSimulationPolicy(request),
    );
    if (!move) return null;
    return buildSynthesisStep(
      {
        stage: move.recipe.stage,
        pool: move.recipe.pool,
        stars: move.recipe.stars,
        times: 1,
        maxTimes: Math.floor(stock[move.recipe.pool][move.recipe.stars[0]] / 3),
      },
      1,
      stock.byType,
      plan.preferences,
    );
  }, [plan, includeTrial, request, stock]);

  const displaySteps = extraStep ? [extraStep] : plan.steps;
  const firstStep = displaySteps[0] ?? null;
  const totalCount = extraStep ? 1 : plan.total;
  const reserve = formatReserveSummary(plan);
  /** 非太阴高星底卡缺低星辅料时，给出需补齐的 1–3 星张数提示。 */
  const { variant } = plan.remaining;
  const highBases = variant[5] + variant[6];
  const waitingBases = highBases || (keepsFourStar(plan.preferences) ? variant[4] : 0);
  const missingLow = 2 * waitingBases - variant[1] - variant[2] - variant[3];
  const titleId = useId();

  return (
    <div className="synthesis-plan-view">
      <div className="synthesis-plan-overview">
        <SectionHeader
          id={titleId}
          title="合成顺序"
          description="按当前两级目标与原库存排序；每手产出留用达标卡，其余按实际结果回池继续合。"
          actions={
            displaySteps.length > 0 && (
              <span className="synthesis-total">
                原库存共 <strong>{totalCount.toLocaleString('zh-CN')}</strong> 次 ·{' '}
                {displaySteps.length} 步
              </span>
            )
          }
        />
      </div>

      {displaySteps.length > 0 ? (
        <ol className="synthesis-step-list" aria-labelledby={titleId}>
          {displaySteps.map((step, index) => (
            <SynthesisStepItem
              key={`${step.order}-${step.pool}-${step.stars.join('')}-${step.stage}`}
              step={step}
              target={plan.preferences.target}
              isFirst={index === 0}
              isExtraTrial={extraStep !== null}
              game={extraStep ? null : game}
              gameIndex={extraStep ? null : index}
            />
          ))}
        </ol>
      ) : (
        <div className="synthesis-empty-box" role="status">
          <p className="synthesis-empty">当前库存没有可排的配方。</p>
          {canTryUpgrade && (
            <Checkbox
              className="synthesis-keep-toggle"
              checked={includeTrial}
              onChange={setTryUpgrade}
              label="试一手 4 + 4 + 4 太阴符咒升星"
            />
          )}
        </div>
      )}

      {reserve && <p className="synthesis-note">按顺序投料后，原库存还剩 {reserve}。</p>}
      {missingLow > 0 && (
        <p className="synthesis-note">
          余下的{highBases ? '五、六星' : '四星'}非太阴底卡各合一手，还缺{' '}
          <strong>{missingLow.toLocaleString('zh-CN')}</strong> 张 1–3 星非太阴。
        </p>
      )}

      {(firstStep || canTryUpgrade) && (
        <SynthesisSimulationPanel
          request={active ? request : null}
          first={firstStep}
          canTryUpgrade={canTryUpgrade}
          tryUpgrade={includeTrial}
          onTryUpgrade={setTryUpgrade}
        />
      )}
    </div>
  );
}
