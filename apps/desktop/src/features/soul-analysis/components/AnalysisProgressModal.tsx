/** @file 御魂分析后台计算进度弹框：复用共享 ProgressBarBlock 展示五阶段进度、百分比与取消按钮。 */
import { Button, Dialog, ProgressBarBlock } from '@zaiji/ui';
import type { FullAnalysisPhase, FullAnalysisProgress } from '../services/full-analysis-types';

/** 进度弹框入参。 */
export interface AnalysisProgressModalProps {
  /** 是否处于计算中并显示弹框。 */
  readonly open: boolean;
  /** Worker 实时上报的进度信息。 */
  readonly progress: FullAnalysisProgress | null;
  /** 点击取消立即中止后台线程并保留上次缓存结果。 */
  readonly onCancel: () => void;
}

/** 进度条下方展示的五个核心阶段节点。 */
const PIPELINE_STAGES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly phases: readonly FullAnalysisPhase[];
}> = [
  { id: 'speed', label: '一速御魂', phases: ['indexing', 'speed'] },
  { id: 'speedDps', label: '速度输出与传家宝', phases: ['speedDps', 'heirloom'] },
  { id: 'matrix', label: 'PVE 输出矩阵', phases: ['matrix'] },
  { id: 'assist', label: '常规辅助', phases: ['assist'] },
  { id: 'radar', label: '御魂雷达与胚子', phases: ['radar', 'upgrade', 'done'] },
];

/** 计算当前所处的阶段索引（0~4）。@param phase 细粒度阶段。@returns 节点序号。 */
function resolveStageIndex(phase: FullAnalysisPhase | undefined): number {
  if (!phase) return 0;
  const idx = PIPELINE_STAGES.findIndex((stage) => stage.phases.includes(phase));
  return idx >= 0 ? idx : 0;
}

/**
 * 渲染全板块御魂分析的阻塞式进度弹框，自动适配三套主题并在取消时保留上次缓存。
 * @param props 开关、实时进度与取消回调。
 * @returns 原生无障碍进度弹框。
 */
export function AnalysisProgressModal({ open, progress, onCancel }: AnalysisProgressModalProps) {
  if (!open) return null;

  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0;
  const activeStageIndex = resolveStageIndex(progress?.phase);
  const stageTitle = progress?.stageTitle ?? '准备御魂索引';
  const currentLabel = progress?.currentLabel ?? '正在启动后台分析线程…';

  const footer = (
    <>
      <span className="sa-muted">取消分析会立即中止后台线程，并保留上一次已缓存的分析结果</span>
      <Button size="sm" variant="secondary" onClick={onCancel}>
        取消分析
      </Button>
    </>
  );

  return (
    <Dialog
      open={open}
      title="正在分析御魂数据"
      onClose={onCancel}
      closable={false}
      closeLabel="关闭"
      className="sa-progress-modal"
      footer={footer}
    >
      <ProgressBarBlock
        variant="plain"
        className="sa-dialog-stack"
        label={`当前阶段：${stageTitle}`}
        progressLabel="御魂分析进度"
        value={percent}
        max={100}
        detail={currentLabel}
      >
        <div className="sa-progress-stages" aria-label="分析阶段顺序">
          {PIPELINE_STAGES.map((stage, index) => {
            let stateClass = 'sa-stage-chip';
            if (index < activeStageIndex || progress?.phase === 'done') {
              stateClass = 'sa-stage-chip is-done';
            } else if (index === activeStageIndex) {
              stateClass = 'sa-stage-chip is-active';
            }
            return (
              <span key={stage.id} className={stateClass}>
                {stage.label}
              </span>
            );
          })}
        </div>
      </ProgressBarBlock>
    </Dialog>
  );
}
