/** @file 御魂分析模块内部共用的印章语义色、雷达档位元数据与数值格式化辅助函数。 */
import { formatDisplayNumber } from '../../../shared/number-format';
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  RadarAxisId,
  RadarAxisResult,
  RadarTier,
  SuitRadarReport,
} from '../model/radar-types';

/** 御魂分析印章与详情抽屉共用的语义色调枚举。 */
export type AnalysisStampTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/**
 * 拼装御魂分析共用印章样式类名。
 * @param tone 语义色调（neutral 不附加修饰后缀）。
 * @param numeric 是否启用等宽数字排版 `sa-num`。
 * @returns 完整 CSS 类名字符串。
 */
export function stampClassName(tone: AnalysisStampTone = 'neutral', numeric = false): string {
  const tonePart = tone === 'neutral' ? '' : ` sa-stamp--${tone}`;
  const numPart = numeric ? ' sa-num' : '';
  return `sa-stamp${tonePart}${numPart}`;
}

/**
 * 格式化带正号前缀的速度展示数值（如 `+17.25`）。
 * @param value 速度数值。
 * @param digits 小数显示位数（默认 2 位）。
 * @returns 带 `+` 前缀的格式化字符串。
 */
export function formatSignedSpeed(value: number, digits = 2): string {
  return `+${formatDisplayNumber(value, digits)}`;
}

/** 雷达七档练度到中文标签与印章语义色的唯一映射表，供详情面板与抽屉适配共用。 */
export const RADAR_TIER_META: Readonly<
  Record<RadarTier, { readonly text: string; readonly tone: AnalysisStampTone }>
> = {
  exceed_top: { text: '超标杆 100+', tone: 'success' },
  top: { text: '顶配', tone: 'success' },
  graduate: { text: '毕业', tone: 'success' },
  pass: { text: '达标', tone: 'info' },
  starter: { text: '起步', tone: 'warning' },
  below_starter: { text: '待发育', tone: 'danger' },
  na: { text: '暂不可评', tone: 'neutral' },
};

/** 雷达查看配装明细回调载荷，与通用详情抽屉字段对齐。 */
export interface RadarInspectPayload {
  /** 弹窗标题、核心指标摘要、状态文案与语义色。 */
  readonly title: string;
  readonly metricSummary: string;
  readonly statusText: string;
  readonly statusTone: AnalysisStampTone;
  /** 口径说明、六件御魂、套装编号、雷达轴编号与最弱槽位。 */
  readonly note: string;
  readonly pieces: readonly SoulRecord[];
  readonly suitId: string;
  readonly axisId: RadarAxisId;
  readonly weakestSlot: number | null;
}

/**
 * 组装单套装雷达顶点的通用详情抽屉载荷。
 * @param suit 套装雷达报告。
 * @param axis 当前选中雷达轴结果。
 * @param pieces 对应六件御魂。
 * @param digits 数值小数显示精度。
 * @returns 标准雷达查看载荷。
 */
export function buildRadarInspectPayload(
  suit: SuitRadarReport,
  axis: RadarAxisResult,
  pieces: readonly SoulRecord[],
  digits: number,
): RadarInspectPayload {
  const rawStr =
    axis.rawValue !== null ? `${formatDisplayNumber(axis.rawValue, digits)}${axis.unit}` : '未成套';
  return {
    title: `${suit.suitName} · ${axis.label}`,
    metricSummary: rawStr,
    statusText: axis.exceededTop ? '超标杆 100+' : `刻度 ${axis.score ?? 0}`,
    statusTone: RADAR_TIER_META[axis.tier].tone,
    note: axis.anchors.formulaNote,
    pieces,
    suitId: suit.suitId,
    axisId: axis.axisId,
    weakestSlot: axis.weakestSlot,
  };
}
