/** @file 展示单条成就及其进度和奖励。 */
import { ProgressBar } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { AchievementRewards } from './AchievementRewards';
import './honors.css';
/** 成就卡片输入。 */
interface AchievementCardProps {
  /** 已读取的一条成就。 */ item: NonNullable<AccountSnapshot['achievements']>[number];
}
/** 展示成就。@param props 成就记录。@returns 成就卡片。 */
export function AchievementCard({ item }: AchievementCardProps) {
  return (
    <article className="honor-achievement">
      <div className="honor-achievement-title">
        <strong>{item.name || `成就 ${item.id}`}</strong>
        <span>{item.finished ? '已完成' : '未完成'}</span>
      </div>
      <p>{item.description}</p>
      <p>
        进度：{item.finished ? '已完成' : `${item.current ?? '—'} / ${item.total ?? '—'}`} ·
        成就点：{item.points ?? '—'} · {item.claimed ? '奖励已领取' : '奖励未领取'}
      </p>
      <AchievementRewards rewards={item.rewards} />
      {!item.finished && item.current != null && item.total != null && item.total > 0 && (
        <ProgressBar
          ariaLabel={`${item.name ?? '成就'}进度`}
          value={Math.min(item.current, item.total)}
          max={item.total}
          height={6}
        />
      )}
    </article>
  );
}
