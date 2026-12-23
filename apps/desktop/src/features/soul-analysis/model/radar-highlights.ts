/** @file 御魂雷达全局顶点构造辅助、优势/短板 Top3 提炼与自动练度画像标签生成。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  GlobalRadarAxisId,
  GlobalRadarAxisResult,
  RadarAnchors,
  RadarAxisStatus,
  RadarEmbryoCandidate,
  RadarHighlightItem,
  SuitRadarReport,
} from './radar-types';
import { normalizeByAnchors } from './radar-metrics';
import { calcPotentialScore } from './radar-embryo';

/** 全局顶点基础信息。 */
export interface GlobalBase {
  /** 轴标识、名称与公开锚点。 */
  axisId: GlobalRadarAxisId;
  label: string;
  anchors: RadarAnchors;
  /** 代表套装编号与名称。 */
  anchorSuitId: string | null;
  anchorSuitName: string | null;
  /** 关联的高潜胚子列表。 */
  embryos: RadarEmbryoCandidate[];
}

/** 构造异常态全局顶点结果。 */
export function unavailableGlobal(
  base: GlobalBase,
  status: RadarAxisStatus,
  statusReason: string,
): GlobalRadarAxisResult {
  return {
    ...base,
    status,
    statusReason,
    rawValue: null,
    unit: base.anchors.unit,
    score: null,
    potentialScore: null,
    tier: 'na',
    exceededTop: false,
    weakestSlot: null,
    pieces: [],
  };
}

/** 构造正常态全局顶点结果。 */
export function okGlobal(
  base: GlobalBase,
  rawValue: number,
  weakestSlot: number | null,
  pieces: SoulRecord[],
  withPotential: boolean,
): GlobalRadarAxisResult {
  const norm = normalizeByAnchors(rawValue, base.anchors);
  const pot = withPotential
    ? calcPotentialScore(norm.score, base.embryos, weakestSlot)
    : { potentialScore: norm.score };
  return {
    ...base,
    status: 'ok',
    rawValue,
    unit: base.anchors.unit,
    score: norm.score,
    potentialScore: pot.potentialScore,
    tier: norm.tier,
    exceededTop: norm.exceededTop,
    weakestSlot,
    pieces,
  };
}

/** 从核心套装有效默认轴中提炼优势 Top3 与短板 Top3（严格排除未成套与缺资料）。 */
export function buildHighlights(coreSuits: readonly SuitRadarReport[]) {
  const items: RadarHighlightItem[] = [];
  for (const suit of coreSuits) {
    for (const axis of suit.axes) {
      if (
        !axis.enabledByDefault ||
        axis.status !== 'ok' ||
        axis.score === null ||
        axis.rawValue === null
      ) {
        continue;
      }
      items.push({
        suitId: suit.suitId,
        suitName: suit.suitName,
        axisId: axis.axisId,
        axisLabel: axis.label,
        score: axis.score,
        rawValue: axis.rawValue,
        unit: axis.unit,
        tier: axis.tier,
        summary: `${suit.suitName}·${axis.label} ${axis.rawValue.toFixed(1)}${axis.unit}`,
      });
    }
  }
  const strengths = [...items].sort((a, b) => b.score - a.score).slice(0, 3);
  const weaknesses = [...items].sort((a, b) => a.score - b.score).slice(0, 3);
  return { strengths, weaknesses };
}

/** 根据全局八维与数据完整度自动生成练度画像标签。 */
export function buildProfileTags(
  globalAxes: readonly GlobalRadarAxisResult[],
  embryoTotal: number,
  missingRattrCount: number,
): string[] {
  const tags: string[] = [];
  const scoreOf = (id: GlobalRadarAxisId) => globalAxes.find((a) => a.axisId === id)?.score ?? 0;
  if (scoreOf('raw_speed') >= 85) tags.push('先手极速梯队');
  if (scoreOf('pve_output') >= 85) tags.push('PVE 毕业输出');
  if (scoreOf('def_hp_spec') >= 85) tags.push('防生特化扎实');
  if (embryoTotal >= 10) tags.push('高潜胚子储备充足');
  if (missingRattrCount > 0) tags.push('部分旧快照缺强化记录');
  if (tags.length === 0) tags.push('成长发育中账号');
  return tags;
}
