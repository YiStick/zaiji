/** @file 在活动浮层和选中详情中展示相同的已核实奖励。 */
import type { ActivityRewardSummary } from '../model/activity-rewards';

/** 该期活动的公开奖励摘要。 */
interface VersionRewardListProps {
  /** 缺少公告对应的期次时，奖励保留未知。 */
  readonly summary: ActivityRewardSummary | undefined;
}

/** 展示活动奖励摘要。@param props 该期公告摘要。@returns 奖励清单或未知状态。 */
export function VersionRewardList({ summary }: VersionRewardListProps) {
  if (!summary) return <p className="vcal-reward-missing">暂无已核实的奖励信息。</p>;
  return (
    <ul className="vcal-reward-list">
      {summary.rewards.map((reward) => (
        <li key={reward}>{reward}</li>
      ))}
    </ul>
  );
}
