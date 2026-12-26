# 读取永久成就、奖励和角色空间徽章；支持成就与徽章两侧独立分块容错，不因单侧未加载抹除另一侧。


def read_achievements(player):
    """读取永久成就与奖励列表；AchieveDict 未加载或非字典时明确抛错。"""
    from com.data.cdata import currency

    ach_dict = getattr(player, 'AchieveDict', None)
    if not isinstance(ach_dict, dict):
        raise TypeError('AchieveDict is not a dictionary')
    perm_map = ach_dict.get(False, {})
    if not isinstance(perm_map, dict):
        raise TypeError('AchieveDict[False] is not a dictionary')

    achievements = []
    for key, item in list(perm_map.items()):
        info = getattr(item, 'persistentDict', None)
        info = info if isinstance(info, dict) else {}
        rewards = []
        raw_rewards = getattr(item, 'rewardlist', None) or ()
        if isinstance(raw_rewards, (tuple, list)):
            for reward in list(raw_rewards):
                if not isinstance(reward, (tuple, list)) or len(reward) < 2:
                    continue
                reward_id, amount = scalar(reward[0]), scalar(reward[1])
                cfg = currency.data.get(reward[0]) if currency is not None else None
                cfg = cfg if isinstance(cfg, dict) else {}
                rewards.append(
                    {
                        'id': reward_id,
                        'name': scalar(cfg.get('name')),
                        'amount': amount,
                    }
                )
        achievements.append(
            {
                'id': scalar(key),
                'name': scalar(info.get('title')),
                'description': scalar(info.get('content')),
                'finished': bool(getattr(item, 'isfinish', False)),
                'claimed': bool(getattr(item, 'isgetreward', False)),
                'current': scalar(getattr(item, 'curCount', None)),
                'total': scalar(getattr(item, 'totalCount', None)),
                'points': scalar(info.get('achieve_points')),
                'rewards': rewards,
            }
        )
    return achievements


def read_badges(player):
    """读取角色空间徽章与应援挂件；honors 未加载或非序列时明确抛错。"""
    from com.data.cdata import achieve_badge, currency

    raw_honors = getattr(player, 'honors', None)
    if not isinstance(raw_honors, (list, tuple, set)):
        raise TypeError('honors is not a sequence')
    details = getattr(player, 'honors_detail', None)
    badges = []
    for badge_id in list(raw_honors):
        info = achieve_badge.data.get(badge_id) if achieve_badge is not None else None
        info = info if isinstance(info, dict) else {}
        item = currency.data.get(badge_id) if currency is not None else None
        item = item if isinstance(item, dict) else {}
        detail = details.get(_safe_key_text(badge_id), {}) if isinstance(details, dict) else {}
        hero_id = detail.get('dojo_id') if isinstance(detail, dict) else None
        badges.append(
            {
                'id': scalar(badge_id),
                'supportId': scalar(hero_id),
                'name': scalar(info.get('name') or item.get('name')),
                'category': scalar(info.get('type_name')),
                'description': scalar(info.get('desc_zone') or item.get('desc')),
                'iconName': scalar(item.get('normal_icon')),
            }
        )
    return badges


def read_honors(player):
    """同时读取永久成就与角色空间徽章。"""
    return read_achievements(player), read_badges(player)
