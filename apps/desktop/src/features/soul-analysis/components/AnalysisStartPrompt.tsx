/** @file 「御魂分析」首次进入或未缓存时的清爽手动触发引导面板，复用 @zaiji/ui EmptyState 与 Button。 */
import { Button, EmptyState, UiIcon } from '@zaiji/ui';

/** 引导面板入参。 */
export interface AnalysisStartPromptProps {
  /** 是否已完成初始异步缓存检查。 */
  readonly cacheChecked: boolean;
  /** 是否正在后台执行分析。 */
  readonly busy: boolean;
  /** 点击「开始分析」触发全板块 Worker 计算。 */
  readonly onStart: () => void;
}

/**
 * 渲染未生成缓存报告时的引导卡片，避免进入页面即阻塞主线程计算。
 * @param props 缓存检查态、忙碌态与开始回调。
 * @returns 引导面板。
 */
export function AnalysisStartPrompt({ cacheChecked, busy, onStart }: AnalysisStartPromptProps) {
  return (
    <section aria-label="开始御魂分析">
      <EmptyState
        icon="bolt"
        title={cacheChecked ? '尚未生成当前角色的分析报告' : '正在读取上次缓存的分析结果…'}
        description="点击下方按钮后将在后台线程依次完成「一速御魂」「雪御前速度输出与传家宝」「PVE 输出矩阵与 18 位常规辅助」「御魂雷达」与「一键提升胚子」计算，并自动缓存结果。"
        secondaryAction={
          <Button
            variant="primary"
            disabled={busy}
            loading={busy}
            leadingIcon={<UiIcon name="bolt" size="xs" />}
            onClick={onStart}
          >
            开始分析
          </Button>
        }
      />
    </section>
  );
}
