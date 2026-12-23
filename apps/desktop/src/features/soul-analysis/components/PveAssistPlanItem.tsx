/** @file 渲染单个 PVE 辅助方案条目（总面板/御魂加成徽章、数值、参考线与查看/去提升按钮）。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { findAssistPlan } from '../model/pve-assist-presets';
import type { PveAssistPlanResult } from '../model/pve-types';
import { resolveAssistMainOverrides } from '../model/upgrade-categorized';
import type { PveInspectPayload } from './pve-display-format';
import {
  formatPveMetricValue,
  formatPvePanelBrief,
  getPveTierMeta,
  resolvePveFocusKeys,
  resolvePveUpgradeMode,
} from './pve-display-format';

/** 单个辅助方案条目入参。 */
export interface PveAssistPlanItemProps {
  /** 所属式神名称。 */
  readonly heroName: string;
  /** 单个方案求解结果。 */
  readonly plan: PveAssistPlanResult;
  /** 数字展示小数位。 */
  readonly digits: number;
  /** 点击「查看御魂」或「去提升」回调。 */
  readonly onInspect: (payload: PveInspectPayload) => void;
}

/** 提取方案关注的主套装编号（四件套编号，散件为空）。 */
function planFocusSuitId(plan: PveAssistPlanResult): string | null {
  return plan.recipe.kind === 'fourPlusTwo' ? plan.recipe.fourSuitId : null;
}

/**
 * 渲染辅助卡片内的单条配装方案行，明确区分「总面板」与「御魂加成(+)」口径。
 * @param props 式神名称、方案结果与交互回调。
 * @returns 方案展示块。
 */
export const PveAssistPlanItem = memo(function PveAssistPlanItem({
  heroName,
  plan,
  digits,
  onInspect,
}: PveAssistPlanItemProps) {
  const { result } = plan;
  const planDef = findAssistPlan(plan.planId);
  const meta = getPveTierMeta(result.tier);
  const modeBadge = result.panelMode === 'bonus' ? '御魂加成(+)' : '总面板';
  const valueText =
    result.tier === 'empty'
      ? '无解'
      : formatPveMetricValue(result.value, result.metric, result.panelMode, digits);
  const lineText = `${formatPveMetricValue(result.qualifiedLine, result.metric, result.panelMode, 1)} / ${formatPveMetricValue(result.graduatedLine, result.metric, result.panelMode, 1)}`;

  const includeCrit = planDef ? planDef.requireFullCrit : result.totalPanel.crit >= 0.99;
  const hasSlot2Speed = Boolean(planDef?.mainAttrs?.[2]?.includes('speedAdditionVal'));
  const includeSpeed = result.metric === 'speed' || hasSlot2Speed || Boolean(planDef?.minSpeed);

  const openDrawer = (mode: 'view' | 'upgrade') => {
    onInspect({
      targetId: `assist-${plan.planId}`,
      title: `${heroName} · ${plan.label}`,
      metricSummary: `${modeBadge} ${valueText}（参考线 ${lineText}）`,
      statusText: meta.label,
      statusTone: meta.tone,
      note: plan.note,
      pieces: result.pieces,
      focusSuitId: planFocusSuitId(plan),
      focusKeys: resolvePveFocusKeys(result.metric, includeCrit, includeSpeed),
      targetMode: resolvePveUpgradeMode(result.metric, includeCrit, includeSpeed),
      allowedMainAttrsBySlot: resolveAssistMainOverrides(planDef, includeCrit),
      mode,
    });
  };

  return (
    <div className={`pve-plan-row pve-cell--${result.tier}`}>
      <div className="pve-plan-top">
        <strong>{plan.label}</strong>
        <div className="sa-pill-row">
          <span className="pve-mode-tag">{modeBadge}</span>
          <span className={meta.stampClass}>{meta.label}</span>
        </div>
      </div>
      <div className="pve-plan-top">
        <span className="pve-cell-val">{valueText}</span>
        <span className="sa-muted sa-num">参考 {lineText}</span>
      </div>
      <div className="pve-cell-sub">{formatPvePanelBrief(result, 1)}</div>
      <div className="pve-mini-actions">
        <Button
          size="xs"
          variant="ghost"
          className="pve-mini-btn"
          disabled={result.pieces.length === 0}
          onClick={() => openDrawer('view')}
        >
          查看御魂
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="pve-mini-btn"
          onClick={() => openDrawer('upgrade')}
        >
          去提升
        </Button>
      </div>
    </div>
  );
});
