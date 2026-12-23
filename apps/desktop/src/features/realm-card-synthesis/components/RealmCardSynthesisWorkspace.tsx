/** @file 组织同一角色的库存推荐、两级目标栏、游戏方案及顶栏弹框，角色变化时恢复本地方案。 */
import { useId, useMemo, useState } from 'react';
import { EmptyState, ErrorState } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { optimizeGameSynthesis } from '../model/game-synthesis-optimization';
import type { SynthesisStock } from '../model/synthesis-inventory';
import type { SynthesisPlan } from '../model/synthesis-plan';
import type { SynthesisPreferences } from '../model/synthesis-preferences';
import { loadGameSynthesis, saveGameSynthesis } from '../services/game-synthesis-storage';
import type { SavedGameSynthesis } from '../services/game-synthesis-storage';
import { GameSynthesisPlans } from './GameSynthesisPlans';
import { RealmCardInventory } from './RealmCardInventory';
import { RealmCardStockPlan } from './RealmCardStockPlan';
import { SynthesisGoalBar } from './SynthesisGoalBar';
import { SynthesisWorkspaceBar } from './SynthesisWorkspaceBar';
import type { SynthesisView } from './SynthesisWorkspaceBar';
import { SynthesisWorkspaceDialogs } from './SynthesisWorkspaceDialogs';

/** 工作区中的角色和资产均由当前快照提供。 */
interface RealmCardSynthesisWorkspaceProps {
  /** 区服与角色编号组成的本机键；未识别时为空。 */
  readonly role: string | null;
  /** 最新库存的展示信息。 */
  readonly snapshot: AccountSnapshot | null;
  /** 已验证的库存和从其派生的排单。 */
  readonly inventory: SynthesisStock | null;
  readonly plan: SynthesisPlan | null;
  /** 读取失败与旧快照缺项需要不同提示。 */
  readonly readError: boolean;
  /** 两个页签共用的两级目标与留用保护更新入口。 */
  readonly preferences: SynthesisPreferences;
  readonly onPreferencesChange: (preferences: SynthesisPreferences) => void;
}

/** 本机方案装载状态，空白与存储损坏分开显示。 */
interface GameSchemeState {
  /** 最新成功导入的清单，未导入时为空。 */
  readonly saved: SavedGameSynthesis | null;
  /** 读取本机记录失败时的状态。 */
  readonly hasError: boolean;
}

/** 展示当前角色的合成工作区。@param props 当前库存、身份和排单。@returns 可相互核对的两个视图。 */
export function RealmCardSynthesisWorkspace({
  role,
  snapshot,
  inventory,
  plan,
  readError,
  preferences,
  onPreferencesChange,
}: RealmCardSynthesisWorkspaceProps) {
  /** game 同步角色已导入方案，view 控制两页签切换，三个布尔态控制顶栏弹框。 */
  const [game, setGame] = useState(() => recoverGameSchemes(role));
  const [view, setView] = useState<SynthesisView>('stock');
  const [importing, setImporting] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  /** selectedSchemeIndex 与 schemeFocusToken 供缺失方案/顺序冲突弹框直达右侧方案详情。 */
  const [selectedSchemeIndex, setSelectedSchemeIndex] = useState(0);
  const [schemeFocusToken, setSchemeFocusToken] = useState(0);
  const tabId = useId();
  /** optimization 供两个页签共享，missing 与 orderConflicts 分别驱动顶栏弹框。 */
  const optimization = useMemo(
    () =>
      game.saved && inventory && plan
        ? optimizeGameSynthesis(game.saved.schemes, inventory, plan)
        : null,
    [game.saved, inventory, plan],
  );
  const missing = useMemo(
    () => optimization?.steps.filter((step) => step.originallyMissing) ?? [],
    [optimization],
  );
  const orderConflicts = optimization?.orderConflicts ?? [];

  /** 保存当前角色的新方案。@param input 粘贴的游戏分享文本。@returns 无；失败由导入弹框显示。 */
  function handleImport(input: string): void {
    if (!role) throw new Error('请先选择已有档案的角色。');
    setGame({ saved: saveGameSynthesis(role, input), hasError: false });
    setSelectedSchemeIndex(0);
    setMissingOpen(false);
    setConflictsOpen(false);
    setView('game');
    setImporting(false);
  }

  /** 从缺失方案或顺序冲突弹框定位到对应原方案。@param index 原方案零起始索引。@returns 无返回值。 */
  function handleJumpToScheme(index: number): void {
    setSelectedSchemeIndex(index);
    setSchemeFocusToken((token) => token + 1);
    setMissingOpen(false);
    setConflictsOpen(false);
  }

  return (
    <>
      <section className="panel synthesis-panel synthesis-workspace">
        <SynthesisWorkspaceBar
          tabId={tabId}
          view={view}
          hasRole={Boolean(role)}
          hasOptimization={Boolean(game.saved && optimization)}
          orderConflictCount={orderConflicts.length}
          missingCount={missing.length}
          hasPlan={Boolean(optimization && optimization.steps.length > 0)}
          onViewChange={setView}
          onOpenConflicts={() => setConflictsOpen(true)}
          onOpenMissing={() => setMissingOpen(true)}
          onOpenImport={() => setImporting(true)}
        />
        <SynthesisGoalBar preferences={preferences} onChange={onPreferencesChange} />
        <div
          id={`${tabId}-game-panel`}
          role="tabpanel"
          aria-labelledby={`${tabId}-game`}
          hidden={view !== 'game'}
          tabIndex={0}
        >
          {game.saved ? (
            <GameSynthesisPlans
              key={game.saved.importedAt}
              saved={game.saved}
              optimization={optimization}
              preferences={preferences}
              stock={inventory}
              selectedIndex={selectedSchemeIndex}
              onSelectIndex={setSelectedSchemeIndex}
              focusToken={schemeFocusToken}
            />
          ) : game.hasError ? (
            <ErrorState
              title="本地方案无法读取"
              description={
                role
                  ? '从游戏结界卡的合成方案页分享方案码，即可在这里核对原始顺序和选中的卡种。'
                  : '先在顶栏选择已有档案的角色，再导入该角色的游戏方案。'
              }
            />
          ) : (
            <EmptyState
              icon="folder"
              title="还没有游戏方案"
              description={
                role
                  ? '从游戏结界卡的合成方案页分享方案码，即可在这里核对原始顺序和选中的卡种。'
                  : '先在顶栏选择已有档案的角色，再导入该角色的游戏方案。'
              }
            />
          )}
        </div>
        <div
          id={`${tabId}-stock-panel`}
          role="tabpanel"
          aria-labelledby={`${tabId}-stock`}
          hidden={view !== 'stock'}
          tabIndex={0}
        >
          {plan && inventory ? (
            <RealmCardStockPlan
              stock={inventory}
              plan={plan}
              active={view === 'stock'}
              game={
                game.saved && optimization
                  ? { schemes: game.saved.schemes, steps: optimization.steps }
                  : null
              }
            />
          ) : readError ? (
            <ErrorState
              title="结界卡读取失败"
              description="前往数据档案，更新当前角色的结界卡库存。"
            />
          ) : (
            <EmptyState
              icon="folder"
              title="尚未读取结界卡"
              description="前往数据档案，更新当前角色的结界卡库存。"
            />
          )}
        </div>
      </section>
      {inventory && snapshot && <RealmCardInventory inventory={inventory} snapshot={snapshot} />}
      <SynthesisWorkspaceDialogs
        importing={importing}
        missingOpen={missingOpen}
        conflictsOpen={conflictsOpen}
        saved={game.saved}
        optimization={optimization}
        missing={missing}
        orderConflicts={orderConflicts}
        inventory={inventory}
        target={preferences.target}
        onImport={handleImport}
        onJumpToScheme={handleJumpToScheme}
        onCloseImport={() => setImporting(false)}
        onCloseMissing={() => setMissingOpen(false)}
        onCloseConflicts={() => setConflictsOpen(false)}
      />
    </>
  );
}

/** 恢复角色的本机方案。@param role 稳定角色键。@returns 方案与加载状态。 */
function recoverGameSchemes(role: string | null): GameSchemeState {
  if (!role) return { saved: null, hasError: false };
  try {
    return { saved: loadGameSynthesis(role), hasError: false };
  } catch {
    return { saved: null, hasError: true };
  }
}
