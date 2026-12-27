# 离线验证角色头像与头像框读取：覆盖主字段、回退字段、配置映射及异常隔离。
import json
import os
import pathlib
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# SOURCE 指向真实桥接脚本目录，测试与实际构建共用同一份源文件。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


# 模拟只读配置字典，不继承 dict，以验证 BindictProxy 兼容路径。
class MappingProxy:
    # self 为实例，rows 保存原始映射。
    def __init__(self, rows):
        self._rows = rows

    # key 为查询编号，default 为缺失时的默认返回。
    def get(self, key, default=None):
        return self._rows.get(key, default)


# 最小账号替身，类型名满足主脚本 ClientAvatar 校验。
class ClientAvatar:
    # self 为模拟账号；字段由具体用例按需覆盖。
    def __init__(self, **kwargs):
        self.currency = {}
        self.heroes = {}
        self.inventory = {}
        self.myJiejieCardDataDict = {}
        for key, value in kwargs.items():
            setattr(self, key, value)


# 角色头像与头像框读取规则测试。
class AvatarProbeTests(unittest.TestCase):
    # self 为测试实例；加载 probe_helpers 与 avatar_probe 脚本命名空间。
    def setUp(self):
        # namespace 保存脚本导出的函数。
        self.namespace = {}
        for filename in ('probe_helpers.py', 'avatar_probe.py'):
            exec(
                compile((SOURCE / filename).read_text(encoding='utf-8'), filename, 'exec'),
                self.namespace,
            )
        # read 指向被测函数。
        self.read = self.namespace['read_player_avatar']

    # self 为测试实例；优先读取 headIcon['url'] 并按 head_skin 映射道具编号。
    def test_prefers_head_icon_url_and_maps_head_skin_item_id(self):
        # head_skin 模拟已加载的 com.data.cdata.head_skin 配置模块。
        head_skin = types.SimpleNamespace(
            data=MappingProxy({243: MappingProxy({'id': 243, 'itemid': 901163})})
        )
        player = ClientAvatar(
            headIcon={'url': ' http://onmyoji.fp.ps.netease.com/file/sample01 '},
            recordparam={
                'diy_head_icon': {'url': 'http://onmyoji.fp.ps.netease.com/file/fallback'}
            },
            headSkin=243,
        )
        with patch.dict(sys.modules, {'com.data.cdata.head_skin': head_skin}):
            result = self.read(player)
        self.assertEqual(
            result,
            {
                'avatar_url': 'http://onmyoji.fp.ps.netease.com/file/sample01',
                'avatar_frame_id': 243,
                'avatar_frame_item_id': 901163,
            },
        )

    # self 为测试实例；headIcon 为空、空白或非字典时回退 recordparam['diy_head_icon']。
    def test_falls_back_to_recordparam_diy_head_icon(self):
        for bad_head in (None, {}, {'url': '   '}, {'url': 123}, ['not-a-dict']):
            player = ClientAvatar(
                headIcon=bad_head,
                recordparam={
                    'diy_head_icon': {'url': 'http://onmyoji.fp.ps.netease.com/file/diy02'}
                },
                headSkin=101,
            )
            head_skin = types.SimpleNamespace(data={101: {'id': 101, 'itemid': 0}})
            with patch.dict(sys.modules, {'com.data.cdata.head_skin': head_skin}):
                result = self.read(player)
            self.assertEqual(result['avatar_url'], 'http://onmyoji.fp.ps.netease.com/file/diy02')
            self.assertEqual(result['avatar_frame_id'], 101)
            self.assertIsNone(result['avatar_frame_item_id'])

    # self 为测试实例；非法头像框编号或配置表异常均不得抛错或误造数据。
    def test_handles_invalid_ids_and_broken_config_gracefully(self):
        for bad_skin in (None, 0, -5, True, 1.5, '201', 9007199254740992):
            player = ClientAvatar(headIcon={}, recordparam={}, headSkin=bad_skin)
            result = self.read(player)
            self.assertIsNone(result['avatar_url'])
            self.assertIsNone(result['avatar_frame_id'])
            self.assertIsNone(result['avatar_frame_item_id'])

        # broken_table 的 get 会抛出运行时异常，应仅丢弃道具编号而保留 headSkin。
        class BrokenTable:
            def get(self, _key):
                raise RuntimeError('table broken')

        player = ClientAvatar(headSkin=201)
        head_skin = types.SimpleNamespace(data=BrokenTable())
        with patch.dict(sys.modules, {'com.data.cdata.head_skin': head_skin}):
            result = self.read(player)
        self.assertEqual(result['avatar_frame_id'], 201)
        self.assertIsNone(result['avatar_frame_item_id'])

    # self 为测试实例；按 Rust 真实嵌入清单执行整套脚本，验证头像字段写入 player。
    def test_embedded_script_writes_avatar_fields_into_player(self):
        # filenames、script 按 lib.rs 真实顺序拼接，避免顺序偏差。
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)', (SOURCE / 'lib.rs').read_text(encoding='utf-8')
        )
        script = '\n'.join(
            (SOURCE / filename).read_text(encoding='utf-8') for filename in filenames
        )
        player = ClientAvatar(
            name='测试账号',
            headIcon={'url': 'http://onmyoji.fp.ps.netease.com/file/embedded99'},
            headSkin=756,
        )
        head_skin = types.SimpleNamespace(data={756: {'id': 756, 'itemid': 901756}})
        with tempfile.TemporaryDirectory(prefix='读取 测试-') as tmp_dir:
            namespace = {'__reader_root__': tmp_dir}
            with patch.dict(
                sys.modules,
                {
                    'Globals': types.SimpleNamespace(player1=player),
                    'com.data.cdata.head_skin': head_skin,
                },
            ):
                exec(compile(script, '<embedded-agent>', 'exec'), namespace)
            out_path = pathlib.Path(tmp_dir) / ('result-%d.json' % os.getpid())
            result = json.loads(out_path.read_text(encoding='utf-8'))
        self.assertTrue(result['ok'])
        self.assertEqual(
            result['player']['avatar_url'], 'http://onmyoji.fp.ps.netease.com/file/embedded99'
        )
        self.assertEqual(result['player']['avatar_frame_id'], 756)
        self.assertEqual(result['player']['avatar_frame_item_id'], 901756)


if __name__ == '__main__':
    unittest.main()
