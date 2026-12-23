# 只读读取角色已核实的自定义头像地址与当前佩戴头像框；严禁在游戏进程内联网。
# 来源为实机核实的 player.headIcon、recordparam['diy_head_icon']、player.headSkin 与 head_skin 配置。
import sys


def _avatar_types():
    """返回兼容宿主 Python 2 与测试 Python 3 的字符串和整数类型元组。"""
    try:
        # text_types、integer_types 分别对应文本与整型检查元组。
        text_types = (basestring,)
        integer_types = (int, long)
    except NameError:
        text_types = (str,)
        integer_types = (int,)
    return text_types, integer_types


def _positive_avatar_id(value, integer_types):
    """校验正整数编号；value 为待检原始值，integer_types 为整型元组，非法时返回空值。"""
    # max_safe_id 限制在 JavaScript 安全整数范围内，防止前端精度丢失。
    max_safe_id = 9007199254740991
    if (
        isinstance(value, bool)
        or not isinstance(value, integer_types)
        or value <= 0
        or value > max_safe_id
    ):
        return None
    return int(value)


def _extract_avatar_url(container, text_types):
    """从头像字典提取非空地址；container 为源对象，text_types 为文本类型元组。"""
    if container is None or not hasattr(container, 'get'):
        return None
    try:
        # raw_url 是对象中的原始地址字段，空白串视为未提供。
        raw_url = container.get('url')
    except Exception:
        return None
    if not isinstance(raw_url, text_types):
        return None
    # cleaned 去除首尾空白，具体域名白名单和本地缓存由桌面端 Rust 负责。
    cleaned = raw_url.strip()
    return cleaned if cleaned else None


def _lookup_frame_item_id(frame_id, integer_types):
    """按游戏 head_skin 配置表查询头像框对应的道具资源编号；缺失或异常时返回空值。"""
    if frame_id is None:
        return None
    # module 优先复用已加载配置，避免不必要的导入开销。
    module = sys.modules.get('com.data.cdata.head_skin')
    if module is None:
        try:
            from com.data.cdata import head_skin as module
        except Exception:
            return None
    try:
        # table 为配置映射，row 为当前头像框记录；默认框 itemid 为 0 时返回空值。
        table = getattr(module, 'data', None)
        if table is None or not hasattr(table, 'get'):
            return None
        row = table.get(frame_id)
        if row is None or not hasattr(row, 'get'):
            return None
        return _positive_avatar_id(row.get('itemid'), integer_types)
    except Exception:
        return None


def read_player_avatar(player):
    """读取角色自定义头像外链与当前头像框编号；player 为 ClientAvatar，返回三字段字典。"""
    # text_types、integer_types 统一用于本函数内的安全类型校验。
    text_types, integer_types = _avatar_types()
    # avatar_url 优先取 player.headIcon['url']，未命中再回退 recordparam['diy_head_icon']。
    avatar_url = None
    try:
        avatar_url = _extract_avatar_url(getattr(player, 'headIcon', None), text_types)
    except Exception:
        avatar_url = None
    if avatar_url is None:
        try:
            # records 是角色扩展参数字典；仅读取已核实的 diy_head_icon 键。
            records = getattr(player, 'recordparam', None)
            if records is not None and hasattr(records, 'get'):
                avatar_url = _extract_avatar_url(records.get('diy_head_icon'), text_types)
        except Exception:
            avatar_url = None
    # avatar_frame_id 为 player.headSkin，avatar_frame_item_id 为对应道具编号。
    try:
        avatar_frame_id = _positive_avatar_id(getattr(player, 'headSkin', None), integer_types)
    except Exception:
        avatar_frame_id = None
    avatar_frame_item_id = _lookup_frame_item_id(avatar_frame_id, integer_types)
    return {
        'avatar_url': avatar_url,
        'avatar_frame_id': avatar_frame_id,
        'avatar_frame_item_id': avatar_frame_item_id,
    }
