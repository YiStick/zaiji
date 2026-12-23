/** @file 御魂计算 2.0 双栏专业工作台（studio 骨架）：集成 SplitPane、NoticeBanner 与 EmptyState。 */
import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, NoticeBanner, SplitPane } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { updateWorkloadState } from '../../shared/stores/workload-store';
import type { AccountReadState } from '../account-read/overview';
import { AdvancedCard } from './components/AdvancedCard';
import type { CalculatorMode } from './components/CalculatorTopbar';
import { CalculatorTopbar } from './components/CalculatorTopbar';
import { PanelInputs } from './components/PanelInputs';
import { RecipeInputs } from './components/RecipeInputs';
import { ResultDialog } from './components/ResultDialog';
import { TargetSelect } from './components/TargetSelect';
import { TeamWorkbench } from './components/TeamWorkbench';
import { WorkbenchResultPanel } from './components/WorkbenchResultPanel';
import { useLineupHandoff } from './hooks/useLineupHandoff';
import { useSoulCalculator } from './hooks/useSoulCalculator';
import { useTeamCalculator } from './hooks/useTeamCalculator';
import './soul-calculator.css';

/** 页面读取状态与入口。 */
interface SoulCalculatorPageProps {
  /** 共享账号状态。 */
  readonly account: AccountReadState;
  /** 打开读取页。 */
  readonly goToReading: () => void;
}

/** 计算顶部主按钮文案，避免嵌套三元表达式。 */
function resolvePrimaryLabel(mode: CalculatorMode, heroLoading: boolean): string {
  if (mode === 'team') return '开始整队配装';
  if (heroLoading) return '属性加载中…';
  return '开始计算';
}

/** 展示御魂计算 2.0 双栏工作台。 */
export function SoulCalculatorPage({ account, goToReading }: SoulCalculatorPageProps) {
  const [mode, setMode] = useState<CalculatorMode>('single');
  const calculator = useSoulCalculator(account);
  const team = useTeamCalculator(account);
  const handoff = useLineupHandoff();

  /** 接收整队交接并自动切换到整队联合配装模式。 */
  const acceptHandoffTeam = useCallback((): void => {
    const payload = handoff.consume();
    if (!payload) return;
    team.importFromHandoff(payload);
    setMode('team');
  }, [handoff, team]);

  /** 接收交接中的首名式神到单式神精算模式。 */
  const acceptHandoffSingle = useCallback((): void => {
    const payload = handoff.consume();
    const first = payload?.members[0];
    if (!first) return;
    calculator.applyHandoffMember(first);
    setMode('single');
  }, [handoff, calculator]);

  const activeBusy = mode === 'single' ? calculator.busy : team.busy;
  const activeError = mode === 'single' ? calculator.error : team.error;

  useEffect(() => {
    updateWorkloadState({ calculatingSouls: activeBusy });
    return () => updateWorkloadState({ calculatingSouls: false });
  }, [activeBusy]);

  const calculateDisabled =
    mode === 'single'
      ? calculator.busy ||
        calculator.hero.loading ||
        !account.data ||
        Boolean(calculator.constraintsError)
      : team.busy || !account.data || team.members.length === 0;

  return (
    <PageFrame
      page={pageDefinitions['soul-calculator']}
      skeleton="studio"
      headerVariant="compact"
      className="game-assets-content soul-calculator-page sc-root"
    >
      {calculator.last && calculator.resultOpen && (
        <ResultDialog
          value={calculator.last}
          changed={calculator.changed}
          persisted={calculator.persisted}
          onClose={() => calculator.setResultOpen(false)}
        />
      )}

      {account.historyView && (
        <NoticeBanner tone="warning">正在使用历史快照计算，请留意读取时间。</NoticeBanner>
      )}

      <CalculatorTopbar
        mode={mode}
        onModeChange={setMode}
        hasAccount={Boolean(account.data)}
        busy={activeBusy}
        calculateDisabled={calculateDisabled}
        calculateLabel={resolvePrimaryLabel(mode, calculator.hero.loading)}
        onCalculate={mode === 'single' ? calculator.calculate : team.calculateTeam}
        onCancel={mode === 'single' ? calculator.cancel : team.cancelTeam}
        onLoadOwnedHero={calculator.hero.loadFromAccount}
        onReset={mode === 'single' ? calculator.resetAll : team.resetTeam}
        hasSingleResult={Boolean(calculator.last)}
        onOpenResultDialog={() => calculator.setResultOpen(true)}
        pendingHandoff={handoff.pending}
        onAcceptHandoffTeam={acceptHandoffTeam}
        onAcceptHandoffSingle={acceptHandoffSingle}
        onDismissHandoff={handoff.dismiss}
      />

      {activeError && (
        <NoticeBanner
          tone="danger"
          action={
            calculator.needsRead && mode === 'single' ? (
              <Button size="sm" variant="secondary" onClick={goToReading}>
                前往数据档案
              </Button>
            ) : undefined
          }
        >
          {activeError}
        </NoticeBanner>
      )}

      {!account.data && (
        <EmptyState
          icon="folder"
          title="还没有读取游戏资产"
          description="读取账号后，可按阴阳师游戏内精确算法从御魂库存中精算单人或整队配装。"
          actionLabel="前往数据档案"
          onAction={goToReading}
        />
      )}

      {account.data && mode === 'single' && (
        <SplitPane
          preset="42-58"
          className="sc-workbench"
          primary={
            <div className="sc-config-column">
              <PanelInputs controller={calculator.hero} />
              <TargetSelect
                metric={calculator.metric}
                setMetric={calculator.setMetric}
                linked={calculator.linked}
                setLinked={calculator.setLinked}
                damageBonusMode={calculator.damageBonusMode}
                setDamageBonusMode={calculator.setDamageBonusMode}
                kyokotsuOrbs={calculator.kyokotsuOrbs}
                setKyokotsuOrbs={calculator.setKyokotsuOrbs}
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
                sixStarOnly={calculator.sixStarOnly}
                setSixStarOnly={calculator.setSixStarOnly}
                maxLevel={calculator.maxLevel}
                setMaxLevel={calculator.setMaxLevel}
                unequippedOnly={calculator.unequippedOnly}
                setUnequippedOnly={calculator.setUnequippedOnly}
                excludePresets={calculator.excludePresets}
                setExcludePresets={calculator.setExcludePresets}
                occupiedCount={calculator.occupiedCount}
              />
            </div>
          }
          secondary={
            <WorkbenchResultPanel
              busy={calculator.busy}
              progress={calculator.progress}
              onCancel={calculator.cancel}
              last={calculator.last}
              changed={calculator.changed}
              persisted={calculator.persisted}
              selectedIndex={calculator.selectedIndex}
              onSelectIndex={calculator.setSelectedIndex}
              baselineOptions={calculator.baselineOptions}
              baselineId={calculator.baselineId}
              onBaselineChange={calculator.setBaselineId}
              comparison={calculator.comparison}
              onOpenDialog={() => calculator.setResultOpen(true)}
            />
          }
        />
      )}

      {account.data && mode === 'team' && <TeamWorkbench team={team} />}
    </PageFrame>
  );
}
