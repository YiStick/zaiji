/** @file 队伍预设页签复用分组筛选与队伍卡片，空态/异常统一委托 @zaiji/ui EmptyState 与 ErrorState。 */
import { EmptyState, ErrorState } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { PresetReadState } from '../model/preset-validation';
import { TeamPresetBrowser } from './TeamPresetBrowser';

/** 队伍页签接收同一次快照及已校验的队伍资料。 */
interface TeamPresetPanelProps {
  /** 当前角色快照及其预设解析状态。 */
  readonly snapshot: AccountSnapshot | null;
  readonly presets: PresetReadState;
  /** 打开现有的数据档案页。 */
  readonly goToReading: () => void;
}

/** 展示队伍预设。@param props 快照、队伍状态及读取入口。@returns 原有队伍浏览器或状态说明。 */
export function TeamPresetPanel({ snapshot, presets, goToReading }: TeamPresetPanelProps) {
  if (snapshot && presets.status === 'ready')
    return <TeamPresetBrowser presets={presets.data} snapshot={snapshot} />;

  const title = snapshot ? '需要重新读取队伍预设' : '还没有读取账号';
  const description = (
    <>
      {snapshot
        ? '这份快照缺少队伍预设资料，请重新读取账号。'
        : '读取账号后，即可查看游戏内的队伍预设、成员技能与御魂。'}
      {snapshot?.errors?.team_presets && (
        <span style={{ display: 'block', marginTop: 4 }}>
          本次队伍预设读取失败，请重新读取账号。
        </span>
      )}
    </>
  );

  if (presets.status === 'invalid') {
    return (
      <ErrorState
        title={title}
        description={description}
        retryLabel="前往数据档案"
        onRetry={goToReading}
      />
    );
  }

  return (
    <EmptyState
      icon="folder"
      title={title}
      description={description}
      actionLabel="前往数据档案"
      onAction={goToReading}
    />
  );
}
