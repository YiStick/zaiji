/** @file 纯模型跨板块聚合工具：提取同口径 PVE→雷达缓存提示与全量分析条件签名。 */
import { buildPveOptionsSignature } from './pve-options';
import type { PveAssistOptions, PveMatrixOptions, PveMatrixResult } from './pve-types';
import { RADAR_REF_BASE } from './radar-config';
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

function isRadarCompatiblePveMatrix(
  matrix: PveMatrixResult,
  matrixOptions?: PveMatrixOptions,
): boolean {
  if (matrix.panelMode !== undefined && matrix.panelMode !== 'total') return false;
  if (matrix.canCrit === false) return false;
  if (matrix.basePanel) {
    const b = matrix.basePanel;
    if (
      b.attack !== RADAR_REF_BASE.attack ||
      b.defense !== RADAR_REF_BASE.defense ||
      b.hp !== RADAR_REF_BASE.hp ||
      b.speed !== RADAR_REF_BASE.speed ||
      b.crit !== RADAR_REF_BASE.crit ||
      b.critDamage !== RADAR_REF_BASE.critDamage ||
      b.effectHit !== RADAR_REF_BASE.effectHit ||
      b.effectResist !== RADAR_REF_BASE.effectResist
    ) {
      return false;
    }
  }
  if (Array.isArray(matrix.columns) && !matrix.columns.some((col) => col.kind === 'scatter')) {
    return false;
  }
  if (matrixOptions) {
    if (
      !matrixOptions.fullCritOnly ||
      matrixOptions.superStar ||
      (matrixOptions.minSpeed ?? 0) > 0 ||
      matrixOptions.validInnateOnly ||
      !matrixOptions.maxLevelOnly ||
      !matrixOptions.sixStarOnly
    ) {
      return false;
    }
  }
  return true;
}

/**
 * 仅当 PVE 输出矩阵的基础面板与筛选条件严格对齐 `RADAR_REF_BASE` 雷达锚点口径时，提取各四件套已算面板供雷达复用；
 * 跨式神面板（如须佐之男/季）或带额外速度/首领过滤的矩阵返回 `undefined`，交由雷达按 `RADAR_REF_BASE` 独立求解。
 * @param matrix 已完成的 PVE 输出矩阵结果。
 * @param matrixOptions 可选 PVE 矩阵求解参数。
 * @returns 雷达可安全复用的同口径缓存提示或 undefined。
 */
export function extractRadarPveCache(
  matrix: PveMatrixResult | null | undefined,
  matrixOptions?: PveMatrixOptions,
): RadarPveCacheHint | undefined {
  if (!matrix || matrix.rows.length === 0 || !isRadarCompatiblePveMatrix(matrix, matrixOptions)) {
    return undefined;
  }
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
