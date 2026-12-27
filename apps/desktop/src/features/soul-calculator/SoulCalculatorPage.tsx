/** @file 御魂计算 2.0 专业工作台：顶部模式切换与结果摘要胶囊，单式神与整队统一顶部横栏+三列+宽弹框。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, NoticeBanner } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { useNumberFormat } from '../../shared/hooks/useNumberFormat';
import { pageDefinitions } from '../../shared/page-definitions';
import { setSoulCalcTaskBusy } from '../../shared/stores/workload-store';
import type { AccountReadState } from '../account-read/overview';
import type { CalculatorMode } from './components/CalculatorTopbar';
import { CalculatorTopbar } from './components/CalculatorTopbar';
import { SingleWorkbench } from './components/SingleWorkbench';
import { TeamWorkbench } from './components/TeamWorkbench';
import { useLineupHandoff } from './hooks/useLineupHandoff';
import { useSoulCalculator } from './hooks/useSoulCalculator';
import { useTeamCalculator } from './hooks/useTeamCalculator';
import { buildTopbarResultSummary } from './model/topbar-summary';
import './soul-calculator.css';

/** 页面读取状态与入口。 */
interface SoulCalculatorPageProps {
  /** 共享账号状态与跳转数据档案回调。 */
  readonly account: AccountReadState;
  readonly goToReading: () => void;
}

/** 计算顶部主按钮文案：已有缓存结果时切换为「重新计算 / 重新整队配装」。 */
function resolvePrimaryLabel(
  mode: CalculatorMode,
  panelLoading: boolean,
  hasSingleResult: boolean,
  hasTeamResult: boolean,
): string {
  if (panelLoading) return '属性加载中…';
  if (mode === 'team') return hasTeamResult ? '重新整队配装' : '开始整队配装';
  return hasSingleResult ? '重新计算' : '开始计算';
}

/** 展示御魂计算 2.0 顶部横栏 + 三列工作台与宽弹框结果。 */
export function SoulCalculatorPage({ account, goToReading }: SoulCalculatorPageProps) {
  const [mode, setMode] = useState<CalculatorMode>('single');
  const { formatNumber } = useNumberFormat();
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
    const first = handoff.consume()?.members[0];
    if (!first) return;
    calculator.applyHandoffMember(first);
    setMode('single');
  }, [handoff, calculator]);

  const activeBusy = mode === 'single' ? calculator.busy : team.busy;
  const anyCalcBusy = calculator.busy || team.busy;
  const activeError = mode === 'single' ? calculator.error : team.error;
  const activePanelLoading = mode === 'single' ? calculator.hero.loading : team.panelLoading;
  const activeNeedsRead = mode === 'single' ? calculator.needsRead : team.needsRead;
  const soulsReadError = account.data?.errors?.souls?.trim() || '';

  useEffect(() => setSoulCalcTaskBusy('calc-single', calculator.busy), [calculator.busy]);
  useEffect(() => setSoulCalcTaskBusy('calc-team', team.busy), [team.busy]);
  useEffect(
    () => () => {
      setSoulCalcTaskBusy('calc-single', false);
      setSoulCalcTaskBusy('calc-team', false);
    },
    [],
  );

  const baseDisabled = anyCalcBusy || !account.data || Boolean(soulsReadError);
  const calculateDisabled =
    mode === 'single'
      ? baseDisabled || calculator.hero.loading || Boolean(calculator.constraintsError)
      : baseDisabled || team.panelLoading || team.members.length === 0;

  const topbarResultSummary = useMemo(() => {
    if (!account.data) return null;
    const summary = buildTopbarResultSummary({
      mode,
      singleLast: calculator.last,
      singleBusy: calculator.busy,
      singleChanged: calculator.changed,
      singleHeroName: calculator.hero.selection.name,
      teamOutcome: team.outcome,
      teamBusy: team.busy,
      teamTitle: team.cachedLineupTitle,
      formatNumber,
    });
    return mode === 'team' && summary && team.outcome
      ? { ...summary, stale: team.changed }
      : summary;
  }, [
    account.data,
    mode,
    calculator.last,
    calculator.busy,
    calculator.changed,
    calculator.hero.selection.name,
    team.outcome,
    team.busy,
    team.changed,
    team.cachedLineupTitle,
    formatNumber,
  ]);

  const goReadingBtn = (
    <Button size="sm" variant="secondary" onClick={goToReading}>
      前往数据档案
    </Button>
  );

  return (
    <PageFrame
      page={pageDefinitions['soul-calculator']}
      skeleton="studio"
      className="game-assets-content soul-calculator-page sc-root"
    >
      {account.historyView && (
        <NoticeBanner tone="warning">正在使用历史快照计算，请留意读取时间。</NoticeBanner>
      )}
      <CalculatorTopbar
        mode={mode}
        onModeChange={setMode}
        hasAccount={Boolean(account.data)}
        busy={activeBusy}
        calculateDisabled={calculateDisabled}
        calculateLabel={resolvePrimaryLabel(
          mode,
          activePanelLoading,
          Boolean(account.data && calculator.last),
          Boolean(account.data && team.outcome),
        )}
        onCalculate={mode === 'single' ? calculator.calculate : team.calculateTeam}
        onCancel={mode === 'single' ? calculator.cancel : team.cancelTeam}
        onLoadOwnedHero={calculator.hero.loadFromAccount}
        onReset={mode === 'single' ? calculator.resetAll : team.resetTeam}
        resultSummary={topbarResultSummary}
        onOpenResultDialog={() =>
          mode === 'single' ? calculator.setResultOpen(true) : team.setResultOpen(true)
        }
        pendingHandoff={handoff.pending}
        onAcceptHandoffTeam={acceptHandoffTeam}
        onAcceptHandoffSingle={acceptHandoffSingle}
        onDismissHandoff={handoff.dismiss}
      />
      {account.data && soulsReadError && (
        <NoticeBanner tone="danger" action={goReadingBtn}>
          当前快照御魂读取失败（{soulsReadError}
          ），为防止使用残缺或陈旧库存误导配装，已暂停计算；请重新读取账号。
        </NoticeBanner>
      )}
      {activeError && (
        <NoticeBanner tone="danger" action={activeNeedsRead ? goReadingBtn : undefined}>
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
      {account.data && mode === 'single' && <SingleWorkbench calculator={calculator} />}
      {account.data && mode === 'team' && <TeamWorkbench team={team} />}
    </PageFrame>
  );
}
