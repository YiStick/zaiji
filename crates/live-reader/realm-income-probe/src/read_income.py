# 读取游戏领取图标实际引用的 SETOTHER_REWARD 参数，不调用任何领取或刷新方法。
# 依赖前置受限序列化及静态代码摘要；字段来源为实机 JiejieManageScene.updateHeroHarvestIcon。


def _zaiji_read_foster_reward(player, snapshot):
    """player 为已定位角色，snapshot 只用于预览；返回完整汇总与来源证据。"""
    import sys

    # definitions、parameter 是已加载的参数定义与游戏领取图标引用的精确键。
    definitions = getattr(sys.modules.get('com.param_def'), 'ParamNameDef', None)
    parameter = getattr(definitions, 'SETOTHER_REWARD', None)
    if parameter is None:
        raise ValueError('SETOTHER_REWARD parameter is not loaded')
    # getter 只检查代码引用；实机已确认该方法仅访问 recordparam，本探针不调用它。
    getter = getattr(player, 'entity_get_param')
    evidence = _zaiji_realm_code_summary(getter)
    if evidence is None:
        raise ValueError('entity_get_param has no inspectable Python code')
    if evidence['names'] != ['recordparam']:
        raise ValueError('entity_get_param no longer references only recordparam')
    # records、reward 只读取精确参数，缺失与空列表分别表达。
    records = getattr(player, 'recordparam')
    if not isinstance(records, dict) or parameter not in records:
        raise ValueError('SETOTHER_REWARD is missing from recordparam')
    reward = records[parameter]
    # result 完整校验所有奖励之后才产生总量，preview 的截断不影响汇总。
    result = _zaiji_sum_foster_rewards(reward)
    result['parameter'] = snapshot(parameter)
    result['source'] = 'player.recordparam[ParamNameDef.SETOTHER_REWARD]'
    result['getter_code'] = evidence
    result['preview'] = snapshot(reward[:2])
    # currency_data 只用游戏公共配置解释本次实际读到的资源编号。
    currency_data = getattr(sys.modules.get('com.data.cdata.currency'), 'data', {})
    for row in result['totals']:
        # info 是当前资源的公共说明，名称缺失时保留真实编号和数量；字节串按 UTF-8/GBK 解码。
        info = currency_data.get(row['id'])
        raw_name = info.get('name') if info else None
        if isinstance(raw_name, bytes):
            for enc in ('utf-8', 'gbk'):
                try:
                    raw_name = raw_name.decode(enc)
                    break
                except Exception:
                    pass
            else:
                raw_name = raw_name.decode('utf-8', 'replace')
        row['name'] = raw_name
    return result
