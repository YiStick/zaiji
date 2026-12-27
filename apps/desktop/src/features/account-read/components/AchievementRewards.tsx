/** @file 展示成就奖励的已核对素材与数量。 */
import { AssetImage } from '../../../shared/components/AssetImage';
import type { AchievementReward } from '../../../shared/types/account-types';

/** 与游戏奖励编号核对过的本地图标。 */
const rewardIcons: Record<number, string> = {
  900002: '/assets/resources/jade.png',
  900184: '/assets/resources/ssr-random-ticket.png',
  411: '/assets/shikigami/411.png',
  412: '/assets/shikigami/412.png',
  901106: '/assets/cosmetics/frame-901106.png',
  901193: '/assets/cosmetics/frame-901193.png',
};

/** AchievementRewards 的输入与交互契约，各字段保留业务说明。 */
interface AchievementRewardsProps {
  /** 游戏成就配置中的奖励。 */ rewards: AchievementReward[];
}

/**
 * 展示奖励名称、数量及可用图标。
 * @param props 游戏读取的奖励清单。
 * @returns 奖励列表；缺失图标不猜测替代素材。
 */
export function AchievementRewards({ rewards }: AchievementRewardsProps) {
  const safeRewards = Array.isArray(rewards) ? rewards : [];
  return (
    <div className="honor-reward-list" aria-label="成就奖励">
      {safeRewards.map((reward, index) => (
        <div
          className="honor-reward"
          key={`${reward.id}-${index}`}
          title={reward.name || `物品 ${reward.id}`}
        >
          {rewardIcons[reward.id] ? (
            <span className="honor-reward-icon">
              <AssetImage src={rewardIcons[reward.id]} alt="" loading="lazy" />
            </span>
          ) : (
            <span className="honor-reward-missing">暂无图标</span>
          )}
          <span className="honor-reward-count">
            × {Number.isFinite(reward.amount) ? reward.amount.toLocaleString() : '未知'}
          </span>
          <span className="honor-reward-name">{reward.name || `物品 ${reward.id}`}</span>
        </div>
      ))}
      {!safeRewards.length && <span>无奖励记录</span>}
    </div>
  );
}
