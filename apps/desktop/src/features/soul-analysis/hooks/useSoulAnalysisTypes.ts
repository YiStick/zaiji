/** @file 「御魂分析」全局状态编排 Hook 的类型契约，统一衔接三板块 UI、进度弹框、抽屉与分享弹窗。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PveHeirloomReport } from '../model/pve-heirloom-types';
import type { PveSpeedDpsResult } from '../model/pve-speed-dps';
import type {
  PveAssistCardResult,
  PveAssistOptions,
  PveBatchProgress,
  PveBatchResult,
  PveMatrixCellResult,
  PveMatrixOptions,
} from '../model/pve-types';
import type { SpeedSolveModes } from '../model/speed-types';
import type { UpgradeAdvice, UpgradeDiagnoseInput } from '../model/upgrade-advisor-types';
import type {
  FullAnalysisDataHealth,
  FullAnalysisProgress,
  FullSoulAnalysisSnapshot,
} from '../services/full-analysis-types';

/** 御魂分析三大主板块标识。 */
export type SoulAnalysisTab = 'speed' | 'pve' | 'radar';

/** 打开通用「查看御魂 / 去提升」抽屉所需的目标描述。 */
export interface InspectLoadoutTarget {
  /** 抽屉标题（如「招财猫一速」「狂骨 · 荒骷髅」）。 */
  readonly title: string;
  /** 关键面板指标摘要文案。 */
  readonly metricSummary?: string;
  /** 达标或异常状态徽章文案与色调。 */
  readonly statusText?: string;
  readonly statusTone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  /** 补充口径说明。 */
  readonly note?: string | null;
  /** 6 件（或不足 6 件）原始御魂实例。 */
  readonly pieces: readonly SoulRecord[];
  /** 打开时的初始页签（查看 6 件配装 / 查看短板胚子）。 */
  readonly initialMode?: 'view' | 'upgrade';
  /** 触发「去提升」瓶颈归因与胚子扫描所需的诊断输入。 */
  readonly upgradeInput?: UpgradeDiagnoseInput;
}

/** 面向页面顶栏与提示条的数据健康摘要。 */
export type SoulAnalysisDataHealth = FullAnalysisDataHealth;

/** 供旧适配器与 PVE 板块兼容消费的状态契约。 */
export interface PveAnalysisState {
  readonly matrixOptions: PveMatrixOptions;
  readonly assistOptions: PveAssistOptions;
  readonly setMatrixOptions: (next: PveMatrixOptions) => void;
  readonly patchMatrixOptions: (patch: Partial<PveMatrixOptions>) => void;
  readonly setAssistOptions: (next: PveAssistOptions) => void;
  readonly patchAssistOptions: (patch: Partial<PveAssistOptions>) => void;
  readonly autoKeepCache: boolean;
  readonly setAutoKeepCache: (enabled: boolean) => void;
  readonly result: PveBatchResult | null;
  readonly streamingCells: Readonly<Record<string, PveMatrixCellResult>>;
  readonly streamingAssists: Readonly<Record<string, PveAssistCardResult>>;
  readonly streamingSpeedDps: PveSpeedDpsResult | null;
  readonly streamingHeirlooms: PveHeirloomReport | null;
  readonly busy: boolean;
  readonly progress: PveBatchProgress | null;
  readonly fromCache: boolean;
  readonly persisted: boolean;
  readonly error: string | null;
  readonly cacheChecked: boolean;
  readonly run: (forceRecompute?: boolean) => void;
  readonly cancel: () => void;
}

/** `useSoulAnalysis` 返回的统一页面控制器契约。 */
export interface SoulAnalysisController {
  /** 当前激活的一级板块页签及切换操作。 */
  readonly activeTab: SoulAnalysisTab;
  readonly setActiveTab: (tab: SoulAnalysisTab) => void;
  /** 当前展示的完整分析报告快照（来自上次缓存或本次分析，未分析时为空）。 */
  readonly report: FullSoulAnalysisSnapshot | null;
  /** 是否已完成初始缓存查询、是否来自缓存、当前快照或条件是否已变更。 */
  readonly cacheChecked: boolean;
  readonly fromCache: boolean;
  readonly isStale: boolean;
  /** 全板块后台计算状态、实时进度、异常信息及启动/取消操作。 */
  readonly busy: boolean;
  readonly progress: FullAnalysisProgress | null;
  readonly error: string | null;
  readonly startAnalysis: () => void;
  readonly cancelAnalysis: () => void;
  /** 一速与 PVE 口径参数状态。 */
  readonly speedModes: SpeedSolveModes;
  readonly patchSpeedModes: (patch: Partial<SpeedSolveModes>) => void;
  readonly matrixOptions: PveMatrixOptions;
  readonly setMatrixOptions: (next: PveMatrixOptions) => void;
  /** 顶栏一键提升弹框开关。 */
  readonly upgradeFilterOpen: boolean;
  readonly setUpgradeFilterOpen: (open: boolean) => void;
  /** 通用「查看御魂 / 去提升」详情抽屉状态与按需计算的短板建议。 */
  readonly inspectTarget: InspectLoadoutTarget | null;
  readonly inspectAdvice: UpgradeAdvice | null;
  readonly openInspect: (target: InspectLoadoutTarget) => void;
  readonly closeInspect: () => void;
  /** 顶栏「分享摘要预览」弹框开关。 */
  readonly shareOpen: boolean;
  readonly setShareOpen: (open: boolean) => void;
}
