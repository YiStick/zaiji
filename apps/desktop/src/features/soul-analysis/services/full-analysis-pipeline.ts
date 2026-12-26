/** @file 全板块御魂分析统一求解流水线，供 Web Worker 与无 Worker 环境的同步回退共用。 */
import { buildFullAnalysisSignature, extractRadarPveCache } from '../model/analysis-aggregation';
import { selectAssistPresets } from '../model/pve-assist-presets';
import { buildPveSoulIndex, buildPveSoulIndexFromBuckets } from '../model/pve-bucket';
import { analyzePveHeirlooms } from '../model/pve-heirloom';
import { pveCacheVersion } from '../model/pve-options';
import { getActiveTwoPieceColumns, pveOutputSuitPresets } from '../model/pve-output-presets';
import { solvePveAssists, solvePveMatrix } from '../model/pve-solver';
import { pveSpeedDpsPresets, solvePveSpeedDpsFromIndex } from '../model/pve-speed-dps';
import type { PveBatchResult } from '../model/pve-types';
import { analyzeAccountRadar } from '../model/radar-solver';
import { buildSoulBuckets } from '../model/soul-buckets';
import { analyzeSpeedSouls } from '../model/speed-solver';
import {
  buildGlobalUpgradeBuckets,
  flattenGlobalUpgradeBuckets,
} from '../model/upgrade-categorized';
import { fullAnalysisCacheVersion } from './full-analysis-types';
import type {
  FullAnalysisDataHealth,
  FullAnalysisPhase,
  FullAnalysisProgress,
  FullAnalysisRunRequest,
  FullSoulAnalysisSnapshot,
} from './full-analysis-types';

/** 阶段到中文标题的映射，用于进度弹框展示。 */
const STAGE_TITLES: Readonly<Record<FullAnalysisPhase, string>> = {
  indexing: '准备御魂索引',
  speed: '一速御魂',
  speedDps: '速度输出与传家宝',
  heirloom: '速度输出与传家宝',
  matrix: 'PVE 输出矩阵',
  assist: '常规辅助式神',
  radar: '御魂雷达',
  upgrade: '全局胚子聚合',
  done: '分析完成',
};

/** 构造带百分比的进度对象。 */
function makeProgress(
  phase: FullAnalysisPhase,
  completed: number,
  total: number,
  currentLabel: string,
): FullAnalysisProgress {
  const safeTotal = Math.max(1, total);
  const clamped = Math.max(0, Math.min(safeTotal, completed));
  return {
    phase,
    completed: clamped,
    total: safeTotal,
    percent: Math.round((clamped / safeTotal) * 100),
    stageTitle: STAGE_TITLES[phase],
    currentLabel,
  };
}

/** 估算全板块流水线总步数，保证进度条平稳推进。 */
function estimateTotalSteps(req: FullAnalysisRunRequest): number {
  const matrixRows = pveOutputSuitPresets.length + (req.matrixOptions.extraSuitIds?.length ?? 0);
  const matrixCols = getActiveTwoPieceColumns(req.matrixOptions.includeExtendedColumns).length;
  const assistPlans = selectAssistPresets(req.assistOptions.enabledPresetIds).reduce(
    (sum, item) => sum + item.plans.length,
    0,
  );
  return 1 + 2 + pveSpeedDpsPresets.length + 1 + matrixRows * matrixCols + assistPlans + 3 + 2;
}

/**
 * 依次执行一速、雪御前速度输出+传家宝、PVE 输出矩阵、18 辅助、御魂雷达与全局胚子聚合。
 * @param req 全板块分析请求参数。
 * @param isCancelled 取消判定回调。
 * @param emitProgress 实时进度上报回调。
 * @returns 完整分析报告快照；中途被取消时返回 null。
 */
export function executeFullAnalysisPipeline(
  req: FullAnalysisRunRequest,
  isCancelled: () => boolean,
  emitProgress: (progress: FullAnalysisProgress) => void,
): FullSoulAnalysisSnapshot | null {
  const startedAt = performance.now();
  const total = estimateTotalSteps(req);
  let completed = 0;

  emitProgress(makeProgress('indexing', completed, total, '正在解析六星御魂与胚子库存…'));
  const buckets = buildSoulBuckets(req.souls);
  const pveIndex =
    req.matrixOptions.maxLevelOnly && req.matrixOptions.sixStarOnly
      ? buildPveSoulIndexFromBuckets(buckets)
      : buildPveSoulIndex(req.souls, {
          maxLevelOnly: req.matrixOptions.maxLevelOnly,
          sixStarOnly: req.matrixOptions.sixStarOnly,
        });
  completed += 1;
  if (isCancelled()) return null;

  const diag = buckets.diagnostics;
  const dataHealth: FullAnalysisDataHealth = {
    ...diag,
    hasNotices:
      diag.excludedAssistCount > 0 || diag.missingRollsCount > 0 || diag.missingInnateCount > 0,
  };

  emitProgress(makeProgress('speed', completed, total, '正在求解 42 项一速极限与 1~6 号位分布…'));
  const speedReport = analyzeSpeedSouls(buckets, req.speedModes);
  completed += 2;
  if (isCancelled()) return null;

  emitProgress(makeProgress('speedDps', completed, total, '正在求解雪御前 8 项高速输出预设…'));
  const speedDps = solvePveSpeedDpsFromIndex(pveIndex, {
    validInnateOnly: req.matrixOptions.validInnateOnly,
    maxLevelOnly: req.matrixOptions.maxLevelOnly,
    sixStarOnly: req.matrixOptions.sixStarOnly,
  });
  completed += pveSpeedDpsPresets.length;
  if (isCancelled()) return null;

  emitProgress(makeProgress('heirloom', completed, total, '正在统计首领与普通输出传家宝…'));
  const heirlooms = analyzePveHeirlooms(buckets);
  completed += 1;
  if (isCancelled()) return null;

  const matrix = solvePveMatrix(
    pveIndex,
    req.matrixOptions,
    {
      shouldCancel: isCancelled,
      onProgress: (p) => {
        completed = p.completed;
        emitProgress(makeProgress('matrix', completed, total, p.currentLabel));
      },
    },
    completed,
    total,
  );
  if (isCancelled()) return null;

  const assists = solvePveAssists(
    pveIndex,
    req.assistOptions,
    {
      shouldCancel: isCancelled,
      onProgress: (p) => {
        completed = p.completed;
        emitProgress(makeProgress('assist', completed, total, p.currentLabel));
      },
    },
    completed,
    total,
  );
  if (isCancelled()) return null;

  const pveResult: PveBatchResult = {
    version: pveCacheVersion,
    computedAt: Date.now(),
    matrix,
    assists,
    speedDps,
    heirlooms,
    totalElapsedMs: Math.max(0, performance.now() - startedAt),
  };

  emitProgress(makeProgress('radar', completed, total, '正在生成账号八维与分套装多维雷达…'));
  const radarCache = extractRadarPveCache(matrix, req.matrixOptions);
  const radarReport = analyzeAccountRadar(req.souls, {
    pveCache: radarCache ?? undefined,
    buckets,
  });
  completed += 3;
  if (isCancelled()) return null;

  emitProgress(makeProgress('upgrade', completed, total, '正在聚合速度、PVE 与满属性多有效胚子…'));
  const globalUpgradeBuckets = buildGlobalUpgradeBuckets(speedReport, pveResult, buckets, 30);
  const globalUpgradeItems = flattenGlobalUpgradeBuckets(globalUpgradeBuckets);
  completed = total;
  if (isCancelled()) return null;

  const totalElapsedMs = Math.max(0, performance.now() - startedAt);
  emitProgress(makeProgress('done', total, total, '全部板块分析完成'));

  return {
    version: fullAnalysisCacheVersion,
    accountKey: req.accountKey,
    capturedAt: req.capturedAt,
    optionsSignature: buildFullAnalysisSignature(
      req.speedModes,
      req.matrixOptions,
      req.assistOptions,
    ),
    computedAt: Date.now(),
    totalElapsedMs,
    speedModes: req.speedModes,
    matrixOptions: req.matrixOptions,
    assistOptions: req.assistOptions,
    dataHealth,
    speedReport,
    pveResult,
    radarReport,
    globalUpgradeBuckets,
    globalUpgradeItems,
  };
}
