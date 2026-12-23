/** @file 结界卡合成工作区附属弹框集合：导入方案码、缺失方案清单与顺序冲突弹框。 */
import type {
  GameSchemeOrderConflict,
  GameStepAdvice,
  GameSynthesisOptimization,
} from '../model/game-synthesis-optimization';
import type { SynthesisStock } from '../model/synthesis-inventory';
import type { SynthesisTarget } from '../model/synthesis-preferences';
import type { SavedGameSynthesis } from '../services/game-synthesis-storage';
import { GameSynthesisImport } from './GameSynthesisImport';
import { GameSynthesisMissingRecipes } from './GameSynthesisMissingRecipes';
import { GameSynthesisOrderConflictsDialog } from './GameSynthesisOrderConflictsDialog';

/** 工作区三类辅助弹框的显隐状态、数据与回调。 */
export interface SynthesisWorkspaceDialogsProps {
  /** 是否打开导入方案码弹框。 */
  readonly importing: boolean;
  /** 是否打开缺失方案弹框。 */
  readonly missingOpen: boolean;
  /** 是否打开顺序冲突弹框。 */
  readonly conflictsOpen: boolean;
  /** 当前角色已保存的游戏内方案。 */
  readonly saved: SavedGameSynthesis | null;
  /** 游戏方案与库存推荐的对照优化结果。 */
  readonly optimization: GameSynthesisOptimization | null;
  /** 缺失配方步骤清单。 */
  readonly missing: readonly GameStepAdvice[];
  /** 逆序抢料冲突清单。 */
  readonly orderConflicts: readonly GameSchemeOrderConflict[];
  /** 当前角色已校验库存。 */
  readonly inventory: SynthesisStock | null;
  /** 主目标卡种。 */
  readonly target: SynthesisTarget;
  /** 保存导入的方案码文本。 */
  readonly onImport: (input: string) => void;
  /** 跳转到指定序号原方案并关闭弹框。 */
  readonly onJumpToScheme: (index: number) => void;
  /** 关闭导入、缺失与冲突弹框。 */
  readonly onCloseImport: () => void;
  readonly onCloseMissing: () => void;
  readonly onCloseConflicts: () => void;
}

/** 渲染工作区附属的三类详情与导入弹框。@param props 显隐状态、方案数据与回调。@returns 按需挂载的弹框集合。 */
export function SynthesisWorkspaceDialogs({
  importing,
  missingOpen,
  conflictsOpen,
  saved,
  optimization,
  missing,
  orderConflicts,
  inventory,
  target,
  onImport,
  onJumpToScheme,
  onCloseImport,
  onCloseMissing,
  onCloseConflicts,
}: SynthesisWorkspaceDialogsProps) {
  return (
    <>
      {importing && (
        <GameSynthesisImport replacing={saved !== null} onSave={onImport} onClose={onCloseImport} />
      )}
      {missingOpen && saved && optimization && (
        <GameSynthesisMissingRecipes
          missing={missing}
          schemes={saved.schemes}
          hasPlan={optimization.steps.length > 0}
          stock={inventory}
          target={target}
          onSelect={onJumpToScheme}
          onClose={onCloseMissing}
        />
      )}
      {conflictsOpen && saved && optimization && (
        <GameSynthesisOrderConflictsDialog
          conflicts={orderConflicts}
          schemes={saved.schemes}
          onSelect={onJumpToScheme}
          onClose={onCloseConflicts}
        />
      )}
    </>
  );
}
