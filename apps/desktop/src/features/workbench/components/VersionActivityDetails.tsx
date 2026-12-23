/** @file 展示选中活动的完整时刻、已核实奖励和公告来源。 */
import { rewardsForActivity } from '../model/activity-rewards';
import type { OfficialNotice } from '../model/official-notice';
import { activityStatus, shortDate } from '../model/timeline-model';
import type { VersionActivity } from '../model/types';
import { VersionRewardList } from './VersionRewardList';

/** 详情只消费当前选中条目。 */
interface VersionActivityDetailsProps {
  /** 客户端公共配置中的活动与精确分钟。 */
  readonly activity: VersionActivity;
  /** 当前北京自然日。 */
  readonly today: string;
  /** 最近一次成功检查的官网维护公告。 */
  readonly notices: readonly OfficialNotice[];
}

/** 展示精确起止时刻和奖励。@param props 当前活动。@returns 与时间轴相邻的活动详情。 */
export function VersionActivityDetails({ activity, today, notices }: VersionActivityDetailsProps) {
  /** summary 是选中期次的公告摘要，也供触屏用户点击查看。 */
  const summary = rewardsForActivity(activity, notices);
  return (
    <section className="vcal-details" aria-live="polite" aria-label="活动时间详情">
      <div className="vcal-detail-name">
        <span>已选活动 · {activity.category}</span>
        <h3>{activity.title}</h3>
      </div>
      <dl>
        <div>
          <dt>开始时间</dt>
          <dd>
            {shortDate(activity.start)} <strong>{activity.startTime}</strong>
          </dd>
        </div>
        <div>
          <dt>结束时间</dt>
          <dd>
            {shortDate(activity.end)} <strong>{activity.endTime}</strong>
          </dd>
        </div>
      </dl>
      <span className="vcal-detail-status" data-ending={activity.end === today}>
        {activityStatus(activity, today)}
      </span>
      <div className="vcal-detail-rewards">
        <div className="vcal-detail-reward-heading">
          <strong>活动奖励</strong>
          {summary && (
            <a href={summary.source.url} target="_blank" rel="noreferrer">
              {summary.source.label}
            </a>
          )}
        </div>
        <VersionRewardList summary={summary} />
      </div>
    </section>
  );
}
