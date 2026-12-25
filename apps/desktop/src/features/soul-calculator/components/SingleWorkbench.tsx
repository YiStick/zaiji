/** @file 单式神精算工作台：顶部单行 1×8 式神基础面板、下方三列精调区与统一结果宽弹框。 */
import { memo } from 'react';
import { SoulFilterSwitches } from '@zaiji/game-assets';
import { WorkbenchGrid } from '@zaiji/ui';
import type { useSoulCalculator } from '../hooks/useSoulCalculator';
import { AdvancedCard } from './AdvancedCard';
import { PanelInputs } from './PanelInputs';
import { RecipeInputs } from './RecipeInputs';
import { ResultDialog } from './ResultDialog';
import { TargetSelect } from './TargetSelect';

/** 单式神工作台入参。 */
interface SingleWorkbenchProps {
  /** 单式神计算控制器。 */
  readonly calculator: ReturnType<typeof useSoulCalculator>;
}

/** 渲染单式神顶部通栏 + 三列工作台及按需弹出的超宽结果弹框。 */
export const SingleWorkbench = memo(function SingleWorkbench({ calculator }: SingleWorkbenchProps) {
  return (
    <>
      {(calculator.busy || calculator.last) && calculator.resultOpen && (
        <ResultDialog
          busy={calculator.busy}
          progress={calculator.progress}
          onCancel={calculator.cancel}
          value={calculator.last}
          changed={calculator.changed}
          persisted={calculator.persisted}
          selectedIndex={calculator.selectedIndex}
          onSelectIndex={calculator.setSelectedIndex}
          onClose={() => calculator.setResultOpen(false)}
        />
      )}

      <WorkbenchGrid
        className="sc-workbench-layout"
        headerBand={<PanelInputs controller={calculator.hero} />}
        columns="weighted-3"
        ariaLabel="单式神御魂计算配置工作台"
      >
        <TargetSelect
          metric={calculator.metric}
          setMetric={calculator.setMetric}
          linked={calculator.linked}
          setLinked={calculator.setLinked}
          damageBonusMode={calculator.damageBonusMode}
          setDamageBonusMode={calculator.setDamageBonusMode}
          kyokotsuOrbs={calculator.kyokotsuOrbs}
          setKyokotsuOrbs={calculator.setKyokotsuOrbs}
          title="计算目标与筛选"
          footer={
            <SoulFilterSwitches
              sixStarOnly={calculator.sixStarOnly}
              onSixStarOnlyChange={calculator.setSixStarOnly}
              maxLevel={calculator.maxLevel}
              onMaxLevelChange={calculator.setMaxLevel}
              unequippedOnly={calculator.unequippedOnly}
              onUnequippedOnlyChange={calculator.setUnequippedOnly}
              excludePresets={calculator.excludePresets}
              onExcludePresetsChange={calculator.setExcludePresets}
              occupiedCount={calculator.occupiedCount}
            />
          }
        />
        <RecipeInputs
          sets={calculator.sets}
          setSets={calculator.setSets}
          mainAttrs={calculator.mainAttrs}
          setMainAttrs={calculator.setMainAttrs}
        />
        <AdvancedCard
          rules={calculator.rules}
          setRules={calculator.setRules}
          extra={calculator.extra}
          setExtra={calculator.setExtra}
        />
      </WorkbenchGrid>
    </>
  );
});
