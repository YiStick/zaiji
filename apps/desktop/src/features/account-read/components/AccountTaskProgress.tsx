/** @file 在连接弹框内展示实际进度、失败与部分成功摘要。 */
import { ProgressBarBlock } from '@zaiji/ui';
import type { AccountReadState } from '../overview';

/** 读取进度区域只消费任务阶段和返回状态。 */
interface AccountTaskProgressProps {
  /** 检测和读取共享状态。 */
  readonly account: Pick<
    AccountReadState,
    'task' | 'progress' | 'clients' | 'status' | 'error' | 'readMode'
  >;
}

/** 显示检测或读取阶段。@param props 当前任务。@returns 同一弹框内的进度或结果。 */
export function AccountTaskProgress({ account }: AccountTaskProgressProps) {
  /** 检测无已知总量，使用不定进度。 */
  const { task, progress, clients, status, error, readMode } = account;
  if (task === 'scan') {
    return (
      <ProgressBarBlock
        label="正在检测游戏客户端…"
        progressLabel="客户端检测进度"
        className="account-read-progress"
      />
    );
  }
  if (!progress) return null;
  if (task === 'read') {
    /** currentIndex 只使用扫描清单中的真实位置，等待读取器返回时允许未知。 */
    const currentIndex = clients?.findIndex((client) => client.pid === progress.currentPid) ?? -1;
    /** currentName 与列表使用同一个托管标题，未命名时保留当前行序号。 */
    const currentName =
      clients?.[currentIndex]?.window_title?.trim() || `客户端 ${currentIndex + 1}`;
    return (
      <ProgressBarBlock
        label={currentIndex >= 0 ? `正在读取${currentName}…` : '正在等待读取结果…'}
        progressLabel="批量读取进度"
        value={progress.completed}
        max={progress.total}
        detail={
          <>
            已处理 {progress.completed} / {progress.total} 个客户端。
            {readMode === 'desktop' && '请留意 Windows 的管理员授权提示。'}
          </>
        }
        className="account-read-progress"
      />
    );
  }
  /** partial 计入已更新的档案，并额外说明这些档案存在分类缺失。 */
  const partial = Object.values(status).filter((item) => item.state === 'partial').length;
  const updated = progress.completed - progress.failed;
  const endedEarly = Boolean(error) || progress.completed < progress.total;
  return (
    <div className="account-read-progress" role="status">
      <strong>
        {endedEarly ? '读取提前结束' : '读取完成'} · {updated} 个已更新 · {progress.failed} 个失败
      </strong>
      {(endedEarly || progress.failed > 0) && <p>读取失败的角色保留上次档案，可重新读取。</p>}
      {partial > 0 && <p>{partial} 个账号有分类读取失败，已保留其他成功数据。</p>}
    </div>
  );
}
