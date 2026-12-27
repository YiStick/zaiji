/** @file 展示单条成就及其进度和奖励，复用 @zaiji/ui Badge 与 ProgressBar。 */
import { Badge, ProgressBar } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { AchievementRewards } from './AchievementRewards';
import './honors.css';
/** 成就卡片输入。 */
interface AchievementCardProps {
  /** 已读取的一条成就。 */ item: NonNullable<AccountSnapshot['achievements']>[number];
}
/** 展示成就。@param props 成就记录。@returns 成就卡片。 */
export function AchievementCard({ item }: AchievementCardProps) {
  /** 待领奖用醒目提示色，已完成用成功色，未完成与未知用中性色。 */
  const finishedKnown = typeof item.finished === 'boolean';
  const isFinished = item.finished === true;
  const statusTone = isFinished ? (item.claimed === true ? 'success' : 'warning') : 'neutral';
  const claimLabel =
    item.claimed == null ? '领奖状态未知' : item.claimed ? '奖励已领取' : '奖励未领取';
  return (
    <article className="honor-achievement">
      <div className="honor-achievement-title">
        <strong>{item.name || `成就 ${item.id}`}</strong>
        <Badge tone={statusTone}>
          {!finishedKnown ? '未知' : isFinished ? '已完成' : '未完成'}
        </Badge>
      </div>
      <p className="honor-achievement-desc">{item.description}</p>
      <p className="honor-achievement-meta">
        进度：{isFinished ? '已完成' : `${item.current ?? '—'} / ${item.total ?? '—'}`} · 成就点：
        {item.points ?? '—'} · {claimLabel}
      </p>
      {!isFinished && item.current != null && item.total != null && item.total > 0 && (
        <div className="honor-achievement-progress">
          <ProgressBar
            ariaLabel={`${item.name ?? '成就'}进度`}
            value={Math.min(item.current, item.total)}
            max={item.total}
            height={6}
          />
        </div>
      )}
      <AchievementRewards rewards={item.rewards} />
    </article>
  );
}
