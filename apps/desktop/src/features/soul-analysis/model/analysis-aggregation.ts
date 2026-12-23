/** @file 纯模型跨板块聚合工具：提取 PVE→雷达缓存提示与全量分析条件签名。 */
import { buildPveOptionsSignature } from './pve-options';
import type { PveAssistOptions, PveMatrixOptions, PveMatrixResult } from './pve-types';
import type { RadarPveCacheHint } from './radar-types';
import type { SpeedSolveModes } from './speed-types';

/**
 * 为全板块御魂分析构造稳定选项签名，涵盖一速口径与 PVE 矩阵/辅助参数。
 * @param speedModes 一速求解口径。
 * @param matrixOptions PVE 矩阵参数。
 * @param assistOptions PVE 辅助参数。
 * @returns 可稳定比对的 JSON 签名文本。
 */
export function buildFullAnalysisSignature(
  speedModes: SpeedSolveModes,
  matrixOptions: PveMatrixOptions,
  assistOptions: PveAssistOptions,
): string {
  return JSON.stringify({
    s: {
      th: speedModes.threshold,
      hm: speedModes.hitMode,
      rm: speedModes.resistMode,
      om: speedModes.offenseMode,
      bc: speedModes.baseCrit ?? null,
    },
    p: buildPveOptionsSignature(matrixOptions, assistOptions),
  });
}

/**
 * 从 PVE 输出矩阵中提取各四件套已算出的最优满暴面板，供御魂雷达直接复用以减少重复搜索。
 * @param matrix 已完成的 PVE 输出矩阵结果。
 * @returns 雷达可复用的缓存提示或 undefined。
 */
export function extractRadarPveCache(
  matrix: PveMatrixResult | null | undefined,
): RadarPveCacheHint | undefined {
  if (!matrix || matrix.rows.length === 0) return undefined;
  const isAtk = matrix.metric === 'attackCritDamage';
  const isDef = matrix.metric === 'defenseCritDamage';
  if (!isAtk && !isDef) return undefined;
  const bySuitId: Record<
    string,
    {
      atkCdmg?: number;
      defCdmg?: number;
      pieces?: PveMatrixResult['rows'][number]['cells'][number]['result']['pieces'];
    }
  > = {};
  for (const row of matrix.rows) {
    let bestVal = 0;
    let bestPieces:
      PveMatrixResult['rows'][number]['cells'][number]['result']['pieces'] | undefined;
    for (const cell of row.cells) {
      if (cell.result.value > bestVal && cell.result.pieces.length === 6) {
        bestVal = cell.result.value;
        bestPieces = cell.result.pieces;
      }
    }
    if (bestVal > 0 && bestPieces) {
      bySuitId[row.suitId] = isAtk
        ? { atkCdmg: bestVal, pieces: bestPieces }
        : { defCdmg: bestVal, pieces: bestPieces };
    }
  }
  return Object.keys(bySuitId).length > 0 ? { bySuitId } : undefined;
}
