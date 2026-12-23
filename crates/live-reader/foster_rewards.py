# 完整汇总已结算、尚未领取的寄养奖励；不截断记录，不按式神编号去重。
# 正式读取器与维护探针共同嵌入；任一记录损坏时拒绝给出完整总量。


def _zaiji_sum_foster_rewards(rewards):
    """rewards 是 SETOTHER_REWARD 原值；返回全部记录的资源总量，结构无效时抛错。"""
    # integer_types 兼容宿主整数，布尔值不得作为资源编号或数量。
    try:
        integer_types = (int, long)
    except NameError:
        integer_types = (int,)
    if not isinstance(rewards, (list, tuple)):
        raise TypeError('SETOTHER_REWARD is not a sequence')
    # totals 按资源类型累加；group_count 统计奖励分组，不按重复实例编号合并记录。
    totals = {}
    group_count = 0
    for record_index, record in enumerate(rewards):
        if not isinstance(record, dict):
            raise TypeError('invalid reward record at index %d' % record_index)
        for reward_list in record.values():
            if not isinstance(reward_list, (list, tuple)):
                raise TypeError('invalid reward group at index %d' % record_index)
            group_count += 1
            for pair in reward_list:
                if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                    raise TypeError('invalid reward pair at index %d' % record_index)
                # resource_id、amount 分别为游戏资源类型和该笔奖励数量。
                resource_id, amount = pair
                if (
                    isinstance(resource_id, bool)
                    or not isinstance(resource_id, integer_types)
                    or resource_id <= 0
                    or isinstance(amount, bool)
                    or not isinstance(amount, integer_types)
                    or amount < 0
                ):
                    raise ValueError('invalid reward amount or id at index %d' % record_index)
                totals[resource_id] = totals.get(resource_id, 0) + amount
                if totals[resource_id] > 9007199254740991:
                    raise ValueError('reward total exceeds safe integer range')
    return {
        'record_count': len(rewards),
        'group_count': group_count,
        'complete': True,
        'totals': [{'id': key, 'amount': totals[key]} for key in sorted(totals)],
    }


def read_foster_income(player):
    """player 为已登录角色；仅读取精确累计参数，返回勾玉和体力，不执行游戏方法。"""
    import sys

    # definitions、parameter 从已加载定义解析，不依赖可能变更的参数缩写。
    definitions = getattr(sys.modules.get('com.param_def'), 'ParamNameDef', None)
    parameter = getattr(definitions, 'SETOTHER_REWARD', None)
    if parameter is None:
        raise ValueError('SETOTHER_REWARD parameter is not loaded')
    # records 缺失不同于没有奖励，不能使用空列表默认值。
    records = getattr(player, 'recordparam', None)
    if not isinstance(records, dict) or parameter not in records:
        raise ValueError('SETOTHER_REWARD is missing from recordparam')
    # summary 完整校验所有记录；资源未出现在完整汇总时才能确认为零。
    summary = _zaiji_sum_foster_rewards(records[parameter])
    totals = dict((row['id'], row['amount']) for row in summary['totals'])
    return {'jade': totals.get(900002, 0), 'energy': totals.get(900003, 0)}
