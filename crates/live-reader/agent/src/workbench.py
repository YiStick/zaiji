# 工作台分类读取边界，失败只影响对应资源或活动，不影响其他资产与角色身份。
# 依赖前置 read_foster_income、read_activity_calendar，结果保留 null 与分类错误。


def read_workbench(player, result, errors):
    """player 为角色，result 为输出快照，errors 为分类错误；原地补充工作台只读结果。"""
    try:
        result['unclaimed_foster_reward'] = read_foster_income(player)
    except Exception as error:
        result['unclaimed_foster_reward'] = None
        errors['unclaimed_foster_reward'] = repr(error)
    try:
        result['foster_records'] = read_foster_records(player)
    except Exception as error:
        result['foster_records'] = None
        errors['foster_records'] = repr(error)
    try:
        result['activity_calendar'] = read_activity_calendar()
    except Exception as error:
        result['activity_calendar'] = None
        errors['activity_calendar'] = repr(error)
