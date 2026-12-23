# 读取永久成就、奖励和角色空间徽章；缺失配置时保留编号。
def read_honors(player):
    # currency 和 badge 是游戏内的物品与徽章配置。
    from com.data.cdata import currency, achieve_badge

    achievements = []
    for key, item in player.AchieveDict.get(False, {}).items():
        info = item.persistentDict or {}
        rewards = []
        for reward in item.rewardlist or ():
            if not isinstance(reward, (tuple, list)) or len(reward) < 2:
                continue
            reward_id, amount = reward[0], reward[1]
            config = currency.data.get(reward_id) or {}
            rewards.append({'id': reward_id, 'name': config.get('name'), 'amount': amount})
        achievements.append(
            {
                'id': key,
                'name': info.get('title'),
                'description': info.get('content'),
                'finished': bool(item.isfinish),
                'claimed': bool(item.isgetreward),
                'current': scalar(item.curCount),
                'total': scalar(item.totalCount),
                'points': scalar(info.get('achieve_points')),
                'rewards': rewards,
            }
        )
    # 按游戏徽章明细读取每期应援式神；旧客户端或缺失明细保留未知。
    details = getattr(player, 'honors_detail', {})
    badges = []
    for badge_id in player.honors:
        info = achieve_badge.data.get(badge_id) or {}
        item = currency.data.get(badge_id) or {}
        detail = details.get(str(badge_id), {}) if isinstance(details, dict) else {}
        hero_id = detail.get('dojo_id') if isinstance(detail, dict) else None
        badges.append(
            {
                'id': badge_id,
                'supportId': scalar(hero_id),
                'name': info.get('name') or item.get('name'),
                'category': info.get('type_name'),
                'description': info.get('desc_zone') or item.get('desc'),
                'iconName': item.get('normal_icon'),
            }
        )
    return achievements, badges
