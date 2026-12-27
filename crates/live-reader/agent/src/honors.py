# 纯只读读取永久成就、奖励和角色空间徽章；不触发异线程模块导入，严格区分未加载、未知与未完成。


def read_achievements(player):
    """读取永久成就与奖励列表；AchieveDict 或永久成就子表未加载时明确抛错，绝不伪造空数组。"""
    currency = _get_cdata_module('currency')
    currency_data = getattr(currency, 'data', None) if currency is not None else None

    ach_dict = getattr(player, 'AchieveDict', None)
    if not isinstance(ach_dict, dict):
        raise TypeError('AchieveDict is not a dictionary')
    if False not in ach_dict:
        raise ValueError('permanent achievements are not loaded')
    perm_map = ach_dict[False]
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
                cfg = currency_data.get(reward[0]) if hasattr(currency_data, 'get') else None
                cfg = cfg if isinstance(cfg, dict) else {}
                rewards.append(
                    {
                        'id': reward_id,
                        'name': scalar(cfg.get('name')),
                        'amount': amount,
                    }
                )
        raw_finish = getattr(item, 'isfinish', None)
        raw_claimed = getattr(item, 'isgetreward', None)
        achievements.append(
            {
                'id': scalar(key),
                'name': scalar(info.get('title')),
                'description': scalar(info.get('content')),
                'finished': None if raw_finish is None else bool(raw_finish),
                'claimed': None if raw_claimed is None else bool(raw_claimed),
                'current': scalar(getattr(item, 'curCount', None)),
                'total': scalar(getattr(item, 'totalCount', None)),
                'points': scalar(info.get('achieve_points')),
                'rewards': rewards,
            }
        )
    return achievements


def read_badges(player):
    """读取角色空间徽章与应援挂件；honors 未加载或非序列时明确抛错，配置未加载仅缺省名称。"""
    achieve_badge = _get_cdata_module('achieve_badge')
    currency = _get_cdata_module('currency')
    badge_data = getattr(achieve_badge, 'data', None) if achieve_badge is not None else None
    currency_data = getattr(currency, 'data', None) if currency is not None else None

    raw_honors = getattr(player, 'honors', None)
    if not isinstance(raw_honors, (list, tuple, set)):
        raise TypeError('honors is not a sequence')
    details = getattr(player, 'honors_detail', None)
    badges = []
    for badge_id in list(raw_honors):
        info = badge_data.get(badge_id) if hasattr(badge_data, 'get') else None
        info = info if isinstance(info, dict) else {}
        item = currency_data.get(badge_id) if hasattr(currency_data, 'get') else None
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
