/** @file 「御魂分析」首次进入引导与四态空数据提示（未读取账号、御魂读取失败、御魂域未读取、真实 0 件御魂）。 */
import { Button, EmptyState, NoticeBanner, UiIcon } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** 引导面板入参。 */
export interface AnalysisStartPromptProps {
  /** 是否已完成初始异步缓存检查。 */
  readonly cacheChecked: boolean;
  /** 是否正在后台执行分析。 */
  readonly busy: boolean;
  /** 点击「开始分析」触发全板块 Worker 计算。 */
  readonly onStart: () => void;
}

/** 四态不可分析面板入参。 */
export interface AnalysisUnavailableStateProps {
  /** 当前角色快照，未读取任何角色时为空。 */
  readonly snapshot: AccountSnapshot | null;
  /** 跳转数据档案页回调。 */
  readonly goToReading: () => void;
}

/**
 * 诚实区分未读取角色、御魂域读取失败、御魂域未读取与真实持有 0 件御魂四种状态。
 * @param props 当前账号快照与跳转数据档案页回调。
 * @returns 对应状态的引导或告警视图。
 */
export function AnalysisUnavailableState({ snapshot, goToReading }: AnalysisUnavailableStateProps) {
  if (!snapshot) {
    return (
      <EmptyState
        icon="folder"
        title="还没有可分析的御魂数据"
        description="请先前往数据档案读取角色快照，再查看一速御魂、PVE 达标矩阵与御魂雷达。"
        actionLabel="前往数据档案读取"
        onAction={goToReading}
      />
    );
  }
  if (snapshot.errors?.souls) {
    const reason = snapshot.errors.souls.trim() || '未知读取异常';
    return (
      <>
        <NoticeBanner tone="danger">读取失败：{reason}</NoticeBanner>
        <EmptyState
          icon="folder"
          title="御魂数据读取失败"
          description="当前快照的御魂域读取异常，请前往数据档案重新读取后再执行分析。"
          actionLabel="前往数据档案读取"
          onAction={goToReading}
        />
      </>
    );
  }
  if (!Array.isArray(snapshot.souls)) {
    return (
      <EmptyState
        icon="folder"
        title="御魂数据未读取"
        description="当前快照未包含御魂域数据，请前往数据档案执行包含御魂的读取。"
        actionLabel="前往数据档案读取"
        onAction={goToReading}
      />
    );
  }
  return (
    <EmptyState
      icon="search"
      title="当前账号持有 0 件御魂"
      description="已成功读取御魂域，当前角色背包暂无御魂可分析。"
      actionLabel="前往数据档案读取"
      onAction={goToReading}
    />
  );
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
