/** @file 定义「御魂分析」全板块后台 Worker 调度、流式进度与统一缓存快照的类型契约。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PveAssistOptions, PveBatchResult, PveMatrixOptions } from '../model/pve-types';
import type { AccountRadarReport } from '../model/radar-types';
import type { BucketDiagnostics } from '../model/soul-buckets';
import type { SpeedAnalysisReport, SpeedSolveModes } from '../model/speed-types';
import type { GlobalUpgradeBuckets, GlobalUpgradeFilterItem } from '../model/upgrade-advisor-types';

/** 统一全板块分析缓存版本号；任意板块规则或预设变更时递增以自动失效旧缓存。 */
export const fullAnalysisCacheVersion = 6;

/** 全板块后台计算的阶段标识，按实际求解顺序推进。 */
export type FullAnalysisPhase =
  | 'indexing'
  | 'speed'
  | 'speedDps'
  | 'heirloom'
  | 'matrix'
  | 'assist'
  | 'radar'
  | 'upgrade'
  | 'done';

/** 向界面与进度弹框回传的实时进度状态。 */
export interface FullAnalysisProgress {
  /** 当前所处阶段标识。 */
  readonly phase: FullAnalysisPhase;
  /** 已完成子项数与总子项数。 */
  readonly completed: number;
  readonly total: number;
  /** 0~100 整数完成百分比。 */
  readonly percent: number;
  /** 当前阶段中文名称（如「PVE 输出矩阵」）。 */
  readonly stageTitle: string;
  /** 当前正在求解的具体子项说明。 */
  readonly currentLabel: string;
}

/** 面向顶栏展示的公共分桶数据健康摘要。 */
export interface FullAnalysisDataHealth extends BucketDiagnostics {
  /** 是否存在助势排除、缺强化记录或缺首领固有等提示。 */
  readonly hasNotices: boolean;
}

/** 单个角色维度持久化保存的完整御魂分析报告快照。 */
export interface FullSoulAnalysisSnapshot {
  /** 缓存结构版本号。 */
  readonly version: number;
  /** 角色唯一标识与快照采集时间。 */
  readonly accountKey: string;
  readonly capturedAt: string;
  /** 本次计算采用的一速与 PVE 条件签名。 */
  readonly optionsSignature: string;
  /** 本次分析完成时间戳（毫秒）与总耗时（毫秒）。 */
  readonly computedAt: number;
  readonly totalElapsedMs: number;
  /** 本次计算使用的口径配置，便于缓存恢复后对照展示。 */
  readonly speedModes: SpeedSolveModes;
  readonly matrixOptions: PveMatrixOptions;
  readonly assistOptions: PveAssistOptions;
  /** 三大板块及全局提升完整结果。 */
  readonly dataHealth: FullAnalysisDataHealth;
  readonly speedReport: SpeedAnalysisReport;
  readonly pveResult: PveBatchResult;
  readonly radarReport: AccountRadarReport;
  readonly globalUpgradeBuckets: GlobalUpgradeBuckets;
  readonly globalUpgradeItems: readonly GlobalUpgradeFilterItem[];
}

/** 启动一次全板块后台分析所需的请求参数。 */
export interface FullAnalysisRunRequest {
  readonly accountKey: string;
  readonly capturedAt: string;
  readonly souls: SoulRecord[];
  readonly speedModes: SpeedSolveModes;
  readonly matrixOptions: PveMatrixOptions;
  readonly assistOptions: PveAssistOptions;
  /** 实时进度回调。 */
  readonly onProgress?: (progress: FullAnalysisProgress) => void;
}

/** 全板块分析完成后的返回结果。 */
export interface FullAnalysisRunOutcome {
  /** 最新完成的完整分析报告。 */
  readonly snapshot: FullSoulAnalysisSnapshot;
  /** 是否已成功持久化至 IndexedDB。 */
  readonly persisted: boolean;
}

/** 主线程发往全板块分析 Worker 的消息协议。 */
export type FullAnalysisWorkerRequest =
  | {
      readonly type: 'run';
      readonly jobId: number;
      readonly accountKey: string;
      readonly capturedAt: string;
      readonly souls: SoulRecord[];
      readonly speedModes: SpeedSolveModes;
      readonly matrixOptions: PveMatrixOptions;
      readonly assistOptions: PveAssistOptions;
    }
  | {
      readonly type: 'cancel';
      readonly jobId: number;
    };

/** 全板块分析 Worker 回传主线程的事件协议。 */
export type FullAnalysisWorkerResponse =
  | { readonly type: 'progress'; readonly jobId: number; readonly progress: FullAnalysisProgress }
  | {
      readonly type: 'complete';
      readonly jobId: number;
      readonly snapshot: FullSoulAnalysisSnapshot;
    }
  | { readonly type: 'cancelled'; readonly jobId: number }
  | { readonly type: 'error'; readonly jobId: number; readonly message: string };
