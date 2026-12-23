/** @file 纯函数生成「御魂分析」分享纯文本战报，便于一键复制与分享预览展示。 */
import type { PveBatchResult } from '../model/pve-types';
import type { AccountRadarReport } from '../model/radar-types';
import type { SpeedAnalysisReport } from '../model/speed-types';

/** 分享战报生成的汇总输入。 */
export interface ShareSummaryInput {
  /** 角色名称与快照采集时间。 */
  readonly accountName?: string | null;
  readonly capturedAt?: string | null;
  /** 三大板块的分析结果（PVE 未计算时允许为空）。 */
  readonly speedReport: SpeedAnalysisReport;
  readonly pveResult: PveBatchResult | null;
  readonly radarReport: AccountRadarReport;
  /** 小数展示位数（默认 2 位）。 */
  readonly digits?: number;
}

/** 格式化速度数值。@param value 速度值。@param digits 精度。@returns 文本。 */
function fmtSpeed(value: number | null, digits: number): string {
  return value === null ? '未成套' : `+${value.toFixed(digits)}`;
}

/** 从一速报告按 ID 查找御魂速度文案。@param report 一速报告。@param id 条目编号。@param digits 精度。@returns 文案。 */
function pickSpeedText(report: SpeedAnalysisReport, id: string, digits: number): string {
  const item = report.allItems.find((entry) => entry.id === id);
  return item ? fmtSpeed(item.soulSpeed, digits) : '未成套';
}

/**
 * 汇总一速、PVE 与御魂雷达核心战绩，生成适合社区/群聊粘贴的纯文本战报。
 * @param input 三板块数据与角色抬头信息。
 * @returns 结构化多行纯文本战报。
 */
export function buildShareSummaryText(input: ShareSummaryInput): string {
  const digits = input.digits ?? 2;
  const { speedReport, pveResult, radarReport } = input;
  const name = input.accountName?.trim() || '当前角色';
  const timeText = input.capturedAt ? new Date(input.capturedAt).toLocaleString('zh-CN') : '未知';
  const headTail = speedReport.overview.headTailByThreshold.true17;

  const lines: string[] = [
    `【崽记 · 御魂分析战报】${name}`,
    `快照时间：${timeText} | 六星 +15：${speedReport.diagnostics.sixStarMaxCount} 件 | 0~14 级胚子：${speedReport.diagnostics.embryoCount} 件`,
    '',
    '一、一速御魂硬通货',
    `- 散件一速：${pickSpeedText(speedReport, 'scatter-1', digits)} | 散件二速：${pickSpeedText(speedReport, 'scatter-2', digits)}`,
    `- 招财猫：${pickSpeedText(speedReport, 'basic-300010', digits)} | 火灵：${pickSpeedText(speedReport, 'basic-300019', digits)} | 共潜：${pickSpeedText(speedReport, 'basic-300080', digits)}`,
    `- 满速件：${speedReport.overview.fullSpeedCount} 件 | 真17：${speedReport.overview.true17Count} 件 | 假17：${speedReport.overview.fake17Count} 件 | 真16：${speedReport.overview.true16Count} 件`,
    `- 真17 头 / 命中尾 / 抵抗尾：${headTail.heads.length} / ${headTail.hitTails.length} / ${headTail.resistTails.length}`,
  ];

  lines.push('', '二、PVE 御魂与传家宝');
  if (pveResult?.matrix) {
    const allCells = pveResult.matrix.rows.flatMap((row) => row.cells);
    const qualified = allCells.filter(
      (cell) => cell.result.tier === 'qualified' || cell.result.tier === 'graduated',
    ).length;
    const graduated = allCells.filter((cell) => cell.result.tier === 'graduated').length;
    const bestCell = [...allCells].sort((a, b) => b.result.value - a.result.value)[0];
    const bestText = bestCell
      ? `${bestCell.suitName}×${bestCell.columnName} ${Math.round(bestCell.result.value).toLocaleString('zh-CN')}`
      : '—';
    lines.push(
      `- 输出矩阵（${pveResult.matrix.heroName}）：达标 ${qualified}/${allCells.length} 格（毕业 ${graduated} 格） | 最高：${bestText}`,
    );
  } else {
    lines.push('- 输出矩阵：尚未运行 PVE 批量计算');
  }
  if (pveResult?.speedDps) {
    const passed = pveResult.speedDps.items.filter(
      (item) => item.result.tier === 'qualified' || item.result.tier === 'graduated',
    ).length;
    lines.push(
      `- 速度输出（${pveResult.speedDps.heroName}）：达标 ${passed}/${pveResult.speedDps.items.length} 项`,
    );
  }
  if (pveResult?.heirlooms) {
    const boss = pveResult.heirlooms.bossOutput;
    const normal = pveResult.heirlooms.normalOutput;
    lines.push(
      `- 首领输出传家宝：无速全中 ${boss.totalNoSpeed} 件 / 带速全中 ${boss.totalWithSpeed} 件（4腿+5手 ${boss.withSpeedByRolls.nine} 件）`,
    );
    lines.push(
      `- 普通输出传家宝：无速全中 ${normal.totalNoSpeed} 件 / 带速全中 ${normal.totalWithSpeed} 件（4腿+5手 ${normal.withSpeedByRolls.nine} 件）`,
    );
  }

  lines.push('', '三、御魂雷达画像与优短板');
  const tags =
    radarReport.profileTags.length > 0 ? radarReport.profileTags.join(' · ') : '暂无标签';
  lines.push(`- 练度画像：${tags}`);
  const strengths = radarReport.strengths.map(
    (item) => `${item.suitName}·${item.axisLabel}(${Math.round(item.score)}分)`,
  );
  const weaknesses = radarReport.weaknesses.map(
    (item) => `${item.suitName}·${item.axisLabel}(${Math.round(item.score)}分)`,
  );
  lines.push(`- 优势 Top3：${strengths.length > 0 ? strengths.join(' / ') : '暂无'}`);
  lines.push(`- 短板 Top3：${weaknesses.length > 0 ? weaknesses.join(' / ') : '暂无'}`);

  return lines.join('\n');
}
