# 虚拟定位脚本测试的共用支撑：按 lib.rs 清单组合真实脚本、构造游戏模块替身并执行；不含测试用例。
import contextlib
import io
import json
import pathlib
import re
import sys
import types
from unittest.mock import patch

AGENT_SOURCE = pathlib.Path(__file__).parents[1] / 'location-agent/src'
# 按 lib.rs 中 include_str! 的真实顺序组合片段，不另写容易漂移的手工清单。
SCRIPT = '\n'.join(
    (AGENT_SOURCE / name).read_text(encoding='utf-8')
    for name in re.findall(
        r'include_str!\("([^"]+\.py)"\)', (AGENT_SOURCE / 'lib.rs').read_text(encoding='utf-8')
    )
)


# 构造游戏模块替身；frozen 属性名在写入时被忽略，用于模拟回读不一致。
def game(
    win=(121.4, 31.2),
    lbs=None,
    self_pos=(121.4, 31.2),
    timer=0,
    callback=None,
    frozen=(),
    player=(7, 1),
):
    class Holder(types.SimpleNamespace):
        def __setattr__(self, name, value):
            if name not in frozen:
                super().__setattr__(name, value)

    map_module = Holder(
        win32_pos=win, getRealLocation_timer=timer, getRealLocation_callback=callback
    )
    lbs_module = Holder(login_lbs_king_location=lbs)
    jiejie_module = Holder(jj_self_pos=self_pos)
    synced = []
    if player:
        avatar = types.SimpleNamespace(
            id=player[0], server_id=player[1], sync_self_pos=lambda pos: synced.append(pos)
        )
    else:
        avatar = None
    return (
        map_module,
        lbs_module,
        {
            'module.jiejie.MapManager': map_module,
            'module.lbs_king.LbsKingLogic': lbs_module,
            'com.JiejieData': jiejie_module,
            'Globals': types.SimpleNamespace(player1=avatar, _test_synced=synced),
        },
    )


# 执行真实脚本并返回结果 JSON；request 为一次操作请求。
def run(request, modules):
    output = io.StringIO()

    @contextlib.contextmanager
    def open_file(path, mode):
        yield io.StringIO(json.dumps(request)) if mode == 'r' else output

    with patch.dict(sys.modules, modules), patch('builtins.open', open_file):
        exec(compile(SCRIPT, 'location.py', 'exec'), {'__reader_root__': 'C:/用户/读取 测试'})
    return json.loads(output.getvalue())


# 清除游戏进程内保存的原位置记录，避免用例之间互相影响。
def clear_store():
    if hasattr(sys, '_zaiji_location_original'):
        delattr(sys, '_zaiji_location_original')
