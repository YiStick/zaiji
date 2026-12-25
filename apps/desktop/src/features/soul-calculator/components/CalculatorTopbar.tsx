/** @file 御魂计算顶部模式切换栏、结果摘要胶囊、快捷操作区与来自阵容配置的方案交接提示条。 */
import { memo } from 'react';
import { CalculationResultPill } from '@zaiji/game-assets';
import { Button, UiIcon } from '@zaiji/ui';
import { NumberPrecisionControl } from '../../../shared/components/NumberPrecisionControl';
import type { LineupHandoffPayload } from '../model/lineup-handoff';
import type { CalculatorMode, TopbarResultSummary } from '../model/topbar-summary';

export type { CalculatorMode, TopbarResultSummary } from '../model/topbar-summary';

/** 顶栏所需状态与回调。 */
interface CalculatorTopbarProps {
  /** 当前模式与切换动作。 */
  readonly mode: CalculatorMode;
  readonly onModeChange: (mode: CalculatorMode) => void;
  /** 账号是否已读取、当前是否正在计算、主按钮是否禁用及文案。 */
  readonly hasAccount: boolean;
  readonly busy: boolean;
  readonly calculateDisabled: boolean;
  readonly calculateLabel: string;
  readonly onCalculate: () => void;
  readonly onCancel: () => void;
  /** 快捷动作：从当前角色式神读取、重置条件、打开当前模式结果弹框。 */
  readonly onLoadOwnedHero?: () => void;
  readonly onReset: () => void;
  readonly resultSummary?: TopbarResultSummary | null;
  readonly onOpenResultDialog?: () => void;
  /** 待接收的阵容配置交接方案及处理回调。 */
  readonly pendingHandoff: LineupHandoffPayload | null;
  readonly onAcceptHandoffTeam: () => void;
  readonly onAcceptHandoffSingle: () => void;
  readonly onDismissHandoff: () => void;
}

/** 展示顶部模式切换、上次结果摘要胶囊、全局精度、主计算按钮与阵容交接条。 */
export const CalculatorTopbar = memo(function CalculatorTopbar({
  mode,
  onModeChange,
  hasAccount,
  busy,
  calculateDisabled,
  calculateLabel,
  onCalculate,
  onCancel,
  onLoadOwnedHero,
  onReset,
  resultSummary,
  onOpenResultDialog,
  pendingHandoff,
  onAcceptHandoffTeam,
  onAcceptHandoffSingle,
  onDismissHandoff,
}: CalculatorTopbarProps) {
  return (
    <>
      {pendingHandoff && (
        <div className="sc-handoff-banner" role="region" aria-label="从阵容配置接收方案">
          <div className="sc-handoff-copy">
            <strong>
              收到「阵容配置」发来的方案：{pendingHandoff.lineupTitle}
              {pendingHandoff.variantName ? ` · ${pendingHandoff.variantName}` : ''}
            </strong>
            <span>
              共 {pendingHandoff.members.length} 名式神，含 {pendingHandoff.relations.length}{' '}
              条跨成员配速/面板关系
            </span>
          </div>
          <div className="sc-handoff-actions">
            <Button size="sm" variant="primary" onClick={onAcceptHandoffTeam}>
              导入整队联合配装
            </Button>
            <Button size="sm" variant="secondary" onClick={onAcceptHandoffSingle}>
              仅导入首名式神
            </Button>
            <Button size="sm" variant="ghost" onClick={onDismissHandoff}>
              暂不导入
            </Button>
          </div>
        </div>
      )}
      <div className="sc-topbar">
        <div className="sc-topbar-left">
          <div className="sc-mode-tabs" role="tablist" aria-label="计算模式切换">
            <Button
              size="sm"
              variant="ghost"
              role="tab"
              aria-selected={mode === 'single'}
              className={`sc-mode-tab${mode === 'single' ? ' active' : ''}`}
              onClick={() => onModeChange('single')}
            >
              单式神精算
            </Button>
            <Button
              size="sm"
              variant="ghost"
              role="tab"
              aria-selected={mode === 'team'}
              className={`sc-mode-tab${mode === 'team' ? ' active' : ''}`}
              onClick={() => onModeChange('team')}
            >
              整队联合配装
            </Button>
          </div>

          {resultSummary && onOpenResultDialog && (
            <CalculationResultPill
              label={resultSummary.label}
              metricText={resultSummary.metricText}
              stale={resultSummary.stale}
              busy={resultSummary.busy}
              actionLabel={resultSummary.actionLabel}
              onOpen={onOpenResultDialog}
            />
          )}
        </div>

        <div className="sc-topbar-right">
          <NumberPrecisionControl />
          <div className="sc-topbar-actions">
            {mode === 'single' && hasAccount && onLoadOwnedHero && (
              <Button size="sm" variant="secondary" onClick={onLoadOwnedHero}>
                从当前角色式神读取
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={onReset}>
              重置条件
            </Button>
            {busy ? (
              <Button key="cancel" size="sm" variant="danger" onClick={onCancel}>
                停止计算
              </Button>
            ) : (
              <Button
                key="start"
                size="sm"
                variant="primary"
                leadingIcon={<UiIcon name="bolt" size="xs" />}
                disabled={calculateDisabled}
                onClick={onCalculate}
              >
                {calculateLabel}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
});
