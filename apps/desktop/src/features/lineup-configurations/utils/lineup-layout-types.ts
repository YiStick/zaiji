/**
 * @file 专业工作台与沉浸一图流两种布局外壳共享的业务状态与交互回调契约。
 */
import type { LineupRuleReport } from '../model/lineup-rules';
import type {
  BattleFlowStep,
  LineupDocument,
  LineupVariant,
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
} from '../model/lineup-types';

/** 两种视图外壳完全共享的属性集合。 */
export interface LineupLayoutSharedProps {
  /** 本地阵容列表、当前文档、当前档位、规则体检报告及选中槽位。 */
  readonly documents: readonly LineupDocument[];
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  readonly ruleReport: LineupRuleReport;
  readonly selectedSlotId: string;
  /** 文档切换、新建、槽位选中、标题与档位管理及流程编辑回调。 */
  readonly onSelectDoc: (docId: string) => void;
  readonly onNewDoc: () => void;
  readonly onSelectSlot: (slotId: string) => void;
  readonly onChangeTitle: (title: string) => void;
  readonly onSelectVariant: (variantId: string) => void;
  readonly onAddVariant: () => void;
  readonly onUpdateSlot: (
    slotId: string,
    updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig,
  ) => void;
  readonly onUpdateOnmyoji: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  readonly onChangeFlowSteps: (steps: readonly BattleFlowStep[]) => void;
  /** 资产选择器、官方阵容码、预设/推荐导入、计算器与一图流导出动作。 */
  readonly onPickMainHero: (slotId: string) => void;
  readonly onPickSubHero: (slotId: string) => void;
  readonly onPickSoul: (slotId: string, target: 'mainSet' | 'subSet' | 'thirdSet') => void;
  readonly onPickHunling: () => void;
  readonly onOpenCodeModal: (tab: 'read' | 'generate') => void;
  readonly onOpenImportModal: (tab: 'presets' | 'recommendations') => void;
  readonly onOpenExportModal: () => void;
  readonly onSendToCalculator: (singleSlotId?: string) => void;
}
