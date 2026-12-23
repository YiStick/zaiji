/** @file 展示同一角色快照的御魂方案，空态与异常统一委托 @zaiji/ui EmptyState 与 ErrorState。 */
import { useMemo } from 'react';
import { EmptyState, ErrorState } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { TeamPresetData } from '../../../shared/types/team-preset-types';
import { buildSoulPlanList } from '../model/soul-plan-list';
import { SoulPlanBrowser } from './SoulPlanBrowser';
import '../styles/soul-plans.css';
import '../styles/soul-plan-details.css';

/** 御魂页签的数据来源和既有读取入口。 */
interface SoulPlansPanelProps {
  /** 当前快照与该次读取的队伍资料。 */
  readonly snapshot: AccountSnapshot | null;
  readonly presets: TeamPresetData | null;
  /** 打开数据档案页。 */
  readonly goToReading: () => void;
}

/** 展示御魂方案页签。@param props 快照及读取入口。@returns 方案浏览器与必要的状态说明。 */
export function SoulPlansPanel({ snapshot, presets, goToReading }: SoulPlansPanelProps) {
  /** list 在切换快照时更新，搜索或切换页签复用关联结果。 */
  const list = useMemo(
    () => (snapshot ? buildSoulPlanList(snapshot, presets) : null),
    [snapshot, presets],
  );

  if (!snapshot) {
    return (
      <EmptyState
        icon="folder"
        title="还没有读取账号"
        description="读取角色后，即可查看游戏内保存的御魂配装。"
        actionLabel="前往数据档案"
        onAction={goToReading}
      />
    );
  }
  if (!list) {
    /** readError 区分已有失败记录与旧快照缺少方案库。 */
    const readError = Boolean(snapshot.errors?.soul_plans) || snapshot.soul_plans != null;
    if (readError) {
      return (
        <ErrorState
          title="御魂方案读取失败"
          description="需要包含游戏内御魂方案库的读取结果，才能查看方案和配装。"
          retryLabel="前往数据档案"
          onRetry={goToReading}
        />
      );
    }
    return (
      <EmptyState
        icon="folder"
        title="这份快照没有保存游戏御魂方案"
        description="需要包含游戏内御魂方案库的读取结果，才能查看方案和配装。"
        actionLabel="前往数据档案"
        onAction={goToReading}
      />
    );
  }
  if (list.entries.length === 0 && !list.groups?.length) {
    return (
      <EmptyState
        icon="folder"
        title="暂无御魂方案"
        description="在游戏内保存配装后，重新读取该角色即可查看。"
      />
    );
  }
  return <SoulPlanBrowser {...list} />;
}
