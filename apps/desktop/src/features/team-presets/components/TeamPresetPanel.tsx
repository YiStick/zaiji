/** @file 队伍预设页签：按「读取失败 (ErrorState) -> 未读取 (EmptyState) -> 已就绪」诚实四态分流展示。 */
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

/** 展示队伍预设。@param props 快照、队伍状态及读取入口。@returns 原有队伍浏览器或诚实状态说明。 */
export function TeamPresetPanel({ snapshot, presets, goToReading }: TeamPresetPanelProps) {
  const readError = snapshot?.errors?.team_presets;
  if (snapshot && !readError && presets.status === 'ready') {
    return <TeamPresetBrowser presets={presets.data} snapshot={snapshot} />;
  }

  if (readError || presets.status === 'invalid') {
    return (
      <ErrorState
        title="队伍预设读取失败"
        description={
          readError
            ? `本次队伍预设采集异常（${readError}），请前往数据档案重新读取账号。`
            : '当前快照中的队伍预设数据结构异常，请前往数据档案重新读取账号。'
        }
        retryLabel="前往数据档案"
        onRetry={goToReading}
      />
    );
  }

  return (
    <EmptyState
      icon="folder"
      title={snapshot ? '队伍预设尚未读取' : '还没有读取账号'}
      description={
        snapshot
          ? '这份快照尚未包含队伍预设资料，请前往数据档案勾选「配装预设」重新读取。'
          : '读取账号后，即可查看游戏内的队伍预设、成员技能与御魂。'
      }
      actionLabel="前往数据档案"
      onAction={goToReading}
    />
  );
}
