/** @file 板块二「PVE 御魂」主容器：二级底线页签切换、Worker 进度与缓存状态控制。 */
import { useState } from 'react';
import { Button } from '@zaiji/ui';
import type { PveBatchProgress, PveBatchResult, PveMatrixOptions } from '../model/pve-types';
import { PveAssistCards } from './PveAssistCards';
import { PveHeirloomPanel } from './PveHeirloomPanel';
import { PveMatrixToolbar } from './PveMatrixToolbar';
import { PveOutputMatrix } from './PveOutputMatrix';
import { PveSpeedDpsStrip } from './PveSpeedDpsStrip';
import type { PveInspectPayload } from './pve-display-format';
import '../styles/soul-analysis-pve.css';
import '../styles/soul-analysis-pve-matrix.css';

export type { PveInspectPayload } from './pve-display-format';

/** 板块二 PVE 主容器对外暴露的完整 Props 契约。 */
export interface PveSectionProps {
  /** 当前矩阵求解选项。 */
  readonly matrixOptions: PveMatrixOptions;
  /** 修改矩阵选项时的回调。 */
  readonly onMatrixOptionsChange: (next: PveMatrixOptions) => void;
  /** 最新一次完整批量计算结果（含矩阵、速度输出、18 位辅助与传家宝）。 */
  readonly batchResult: PveBatchResult | null;
  /** 是否正在后台 Worker 计算。 */
  readonly busy: boolean;
  /** Worker 流式进度信息。 */
  readonly progress: PveBatchProgress | null;
  /** 当前结果是否来自 IndexedDB 自动保留缓存。 */
  readonly fromCache: boolean;
  /** 计算异常提示文案（空字符串表示无错误）。 */
  readonly error?: string | null;
  /** 数字展示小数位。 */
  readonly digits?: number;
  /** 触发计算或强制重算回调。 */
  readonly onRecompute: (force: boolean) => void;
  /** 取消进行中的 Worker 计算。 */
  readonly onCancel: () => void;
  /** 点击任意格子、速度输出项或辅助方案的「查看御魂 / 去提升」回调。 */
  readonly onInspect: (payload: PveInspectPayload) => void;
}

/** 二级子页签类型：PVE 输出与传家宝 vs 常规辅助式神。 */
type PveSubTab = 'output' | 'assist';

/**
 * 渲染板块二「PVE 御魂」完整工作台。
 * @param props PVE 状态、进度与交互回调。
 * @returns PVE 板块容器。
 */
export function PveSection({
  matrixOptions,
  onMatrixOptionsChange,
  batchResult,
  busy,
  progress,
  fromCache,
  error,
  digits = 2,
  onRecompute,
  onCancel,
  onInspect,
}: PveSectionProps) {
  const [subTab, setSubTab] = useState<PveSubTab>('output');

  const assistCount = batchResult?.assists.length || 18;
  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;
  const hasSpeedConstraint = matrixOptions.superStar || (matrixOptions.minSpeed ?? 0) > 0;
  const missingInnate = batchResult?.matrix?.missingInnateCount ?? 0;

  return (
    <section className="pve-section" aria-label="PVE 御魂分析">
      <div className="sa-panel pve-status-bar">
        <div className="sa-underline-tray" role="tablist" aria-label="PVE 子板块切换">
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={subTab === 'output'}
            className={`sa-underline-tab ${subTab === 'output' ? 'is-active' : ''}`}
            onClick={() => setSubTab('output')}
          >
            PVE 输出与传家宝
          </Button>
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={subTab === 'assist'}
            className={`sa-underline-tab ${subTab === 'assist' ? 'is-active' : ''}`}
            onClick={() => setSubTab('assist')}
          >
            常规辅助式神（{assistCount}）
          </Button>
        </div>

        <div className="pve-progress-wrap">
          {busy ? (
            <>
              <div className="pve-progress-track" aria-label="PVE 计算进度">
                <div className="pve-progress-fill" style={{ width: `${percent}%` }} />
              </div>
              <span className="sa-muted sa-num">
                {progress?.currentLabel ?? '正在计算'}（{percent}%）
              </span>
            </>
          ) : (
            <div className="sa-pill-row">
              {batchResult && (
                <span className={`sa-stamp ${fromCache ? 'sa-stamp--success' : 'sa-stamp--info'}`}>
                  {fromCache ? '已自动保留' : '本次实时计算'}
                </span>
              )}
              {batchResult && (
                <span className="sa-muted sa-num">
                  耗时 {Math.round(batchResult.totalElapsedMs)} ms
                </span>
              )}
              {missingInnate > 0 && (
                <span className="sa-stamp sa-stamp--warning sa-num">
                  跳过 {missingInnate} 件缺固有首领
                </span>
              )}
            </div>
          )}
        </div>

        <div className="sa-pill-row">
          {busy ? (
            <Button size="sm" variant="secondary" onClick={onCancel}>
              取消计算
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={() => onRecompute(true)}>
              {batchResult ? '重新计算' : '开始计算'}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="sa-dialog-banner sa-dialog-alert" role="alert">
          <strong>计算未完成：</strong>
          <span>{error}</span>
        </div>
      )}

      {subTab === 'output' ? (
        <div className="pve-stack">
          <PveMatrixToolbar options={matrixOptions} onChange={onMatrixOptionsChange} />
          <PveOutputMatrix
            matrix={batchResult?.matrix ?? null}
            fullCritOnly={matrixOptions.fullCritOnly}
            hasSpeedConstraint={hasSpeedConstraint}
            digits={digits}
            onInspect={onInspect}
          />
          <PveSpeedDpsStrip
            data={batchResult?.speedDps ?? null}
            digits={digits}
            onInspect={onInspect}
          />
          <PveHeirloomPanel report={batchResult?.heirlooms ?? null} digits={digits} />
        </div>
      ) : (
        <PveAssistCards cards={batchResult?.assists ?? []} digits={digits} onInspect={onInspect} />
      )}
    </section>
  );
}
