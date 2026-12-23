/** @file 顶栏「分享摘要预览」弹框：汇总三板块核心战绩，复用 DetailDialog 与 CopyTextButton 一键复制。 */
import { useMemo } from 'react';
import { Button, CopyButton, Dialog } from '@zaiji/ui';
import type { PveBatchResult } from '../model/pve-types';
import type { AccountRadarReport } from '../model/radar-types';
import { buildShareSummaryText } from '../model/share-summary-text';
import type { SpeedAnalysisReport } from '../model/speed-types';

/** 分享摘要弹框的输入契约。 */
export interface ShareSummaryModalProps {
  /** 是否打开弹框。 */
  readonly open: boolean;
  /** 关闭弹框回调。 */
  readonly onClose: () => void;
  /** 当前角色名称与快照采集时间。 */
  readonly accountName?: string | null;
  readonly capturedAt?: string | null;
  /** 三大板块的分析报告。 */
  readonly speedReport: SpeedAnalysisReport;
  readonly pveResult: PveBatchResult | null;
  readonly radarReport: AccountRadarReport;
  /** 可选显示精度，默认 2 位小数。 */
  readonly digits?: number;
}

/** 从一速报告读取指定条目的展示速度文本。@param report 一速报告。@param id 条目编号。@param digits 精度。@returns 文本。 */
function formatSpeedItem(report: SpeedAnalysisReport, id: string, digits: number): string {
  const hit = report.allItems.find((item) => item.id === id);
  return hit && hit.soulSpeed !== null ? `+${hit.soulSpeed.toFixed(digits)}` : '未成套';
}

/**
 * 渲染「分享摘要预览」原生模态弹框，汇总一速、PVE 达标/传家宝与雷达优短板并支持纯文本战报一键复制。
 * @param props 三板块数据与开关回调。
 * @returns 模态弹框或空。
 */
export function ShareSummaryModal({
  open,
  onClose,
  accountName,
  capturedAt,
  speedReport,
  pveResult,
  radarReport,
  digits = 2,
}: ShareSummaryModalProps) {
  const summaryText = useMemo(
    () =>
      buildShareSummaryText({
        accountName,
        capturedAt,
        speedReport,
        pveResult,
        radarReport,
        digits,
      }),
    [accountName, capturedAt, speedReport, pveResult, radarReport, digits],
  );

  if (!open) return null;

  const matrixCells = pveResult?.matrix ? pveResult.matrix.rows.flatMap((row) => row.cells) : [];
  const qualifiedCount = matrixCells.filter(
    (cell) => cell.result.tier === 'qualified' || cell.result.tier === 'graduated',
  ).length;
  const graduatedCount = matrixCells.filter((cell) => cell.result.tier === 'graduated').length;
  const bossHeirloom = pveResult?.heirlooms?.bossOutput ?? null;
  const normalHeirloom = pveResult?.heirlooms?.normalOutput ?? null;
  const true17HeadTail = speedReport.overview.headTailByThreshold.true17;

  const footer = (
    <>
      <CopyButton value={summaryText} label="复制纯文本战报" variant="primary" />
      <Button size="sm" variant="secondary" onClick={onClose}>
        关闭
      </Button>
    </>
  );

  return (
    <Dialog
      open={open}
      title={`分享摘要预览 · ${accountName?.trim() || '当前角色'}`}
      onClose={onClose}
      size="xl"
      closeLabel="关闭"
      className="sa-share-dialog"
      footer={footer}
    >
      <div className="sa-dialog-stack">
        <div className="sa-pill-row">
          <span className="sa-stamp sa-stamp--info sa-num">
            {`六星 +15：${speedReport.diagnostics.sixStarMaxCount} 件`}
          </span>
          <span className="sa-stamp sa-num">
            {`0~14 级胚子：${speedReport.diagnostics.embryoCount} 件`}
          </span>
          {radarReport.profileTags.map((tag) => (
            <span key={tag} className="sa-stamp sa-stamp--success">
              {tag}
            </span>
          ))}
        </div>

        <section className="sa-subcard" aria-label="一速硬通货摘要">
          <h3 className="section-title">一速御魂硬通货</h3>
          <div className="sa-pill-row">
            <span className="sa-num">{`散件一速 ${formatSpeedItem(speedReport, 'scatter-1', digits)}`}</span>
            <span className="sa-num">{`招财 ${formatSpeedItem(speedReport, 'basic-300010', digits)}`}</span>
            <span className="sa-num">{`火灵 ${formatSpeedItem(speedReport, 'basic-300019', digits)}`}</span>
            <span className="sa-num">{`满速 ${speedReport.overview.fullSpeedCount} 件`}</span>
            <span className="sa-num">{`真17 ${speedReport.overview.true17Count} 件`}</span>
            <span className="sa-num">{`假17 ${speedReport.overview.fake17Count} 件`}</span>
            <span className="sa-num">{`真16 ${speedReport.overview.true16Count} 件`}</span>
            <span className="sa-num">
              {`真17头/命/抗 ${true17HeadTail.heads.length}/${true17HeadTail.hitTails.length}/${true17HeadTail.resistTails.length}`}
            </span>
          </div>
        </section>

        <section className="sa-subcard" aria-label="PVE 输出与传家宝摘要">
          <h3 className="section-title">PVE 输出与传家宝</h3>
          {pveResult?.matrix ? (
            <div className="sa-pill-row">
              <span className="sa-num">
                {`${pveResult.matrix.heroName}矩阵：达标 ${qualifiedCount}/${matrixCells.length}（毕业 ${graduatedCount}）`}
              </span>
              {bossHeirloom && (
                <span className="sa-num">
                  {`首领传家宝：无速 ${bossHeirloom.totalNoSpeed} / 带速 ${bossHeirloom.totalWithSpeed}`}
                </span>
              )}
              {normalHeirloom && (
                <span className="sa-num">
                  {`输出传家宝：无速 ${normalHeirloom.totalNoSpeed} / 带速 ${normalHeirloom.totalWithSpeed}`}
                </span>
              )}
            </div>
          ) : (
            <p className="sa-muted">
              尚未运行 PVE 批量计算，切至「PVE 御魂」板块后可补齐该部分数据。
            </p>
          )}
        </section>

        <section className="sa-subcard" aria-label="御魂雷达优短板摘要">
          <h3 className="section-title">御魂雷达优势与短板</h3>
          <p className="sa-num">
            {`优势 Top3：${
              radarReport.strengths.length > 0
                ? radarReport.strengths
                    .map((item) => `${item.suitName}·${item.axisLabel}(${Math.round(item.score)})`)
                    .join(' / ')
                : '暂无'
            }`}
          </p>
          <p className="sa-muted sa-num">
            {`短板 Top3：${
              radarReport.weaknesses.length > 0
                ? radarReport.weaknesses
                    .map((item) => `${item.suitName}·${item.axisLabel}(${Math.round(item.score)})`)
                    .join(' / ')
                : '暂无'
            }`}
          </p>
        </section>

        <section className="sa-subcard" aria-label="纯文本战报预览">
          <h3 className="section-title">纯文本战报预览</h3>
          <pre className="sa-share-pre">{summaryText}</pre>
        </section>
      </div>
    </Dialog>
  );
}
