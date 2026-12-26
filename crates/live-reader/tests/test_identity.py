# 验证轻量绑定探测只认可完整 ClientAvatar 身份，不读取或输出账号资产和凭据。
import json
import os
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# 从维护的探测脚本读取真实代码，在真实临时目录验证原子写盘。
SCRIPT = (pathlib.Path(__file__).parents[1] / 'identity-agent/src/identity.py').read_text(
    encoding='utf-8'
)


# 模拟已由完整读取器验证的游戏角色类型。
class ClientAvatar:
    pass


# 执行实际探测脚本，落盘请求与输出均在独立临时目录核验。
def probe(player):
    pid = os.getpid()
    module = types.SimpleNamespace(player1=player)
    with tempfile.TemporaryDirectory(prefix='读取 测试-') as tmp_dir:
        root = pathlib.Path(tmp_dir)
        (root / ('identity-request-%d.json' % pid)).write_text(
            '{"request":"fresh"}', encoding='utf-8'
        )
        with patch.dict(sys.modules, {'Globals': module}):
            exec(compile(SCRIPT, 'identity.py', 'exec'), {'__reader_root__': tmp_dir})
        if list(root.glob('*.tmp')):
            raise AssertionError('存在残留 .tmp 临时文件')
        return json.loads((root / ('identity-result-%d.json' % pid)).read_text(encoding='utf-8'))


# 各种登录阶段都必须明确区分，不能因窗口出现或昵称存在就完成绑定。
class IdentityTests(unittest.TestCase):
    def test_missing_or_placeholder_player_waits(self):
        self.assertFalse(probe(None)['ready'])
        self.assertFalse(
            probe(types.SimpleNamespace(name='角色', server_id=1, short_id=2))['ready']
        )

    def test_valid_identity_omits_assets_and_credentials(self):
        player = ClientAvatar()
        player.name, player.server_id, player.short_id = '真实角色', 10017, 123
        player.password, player.inventory = 'must-not-output', {'private': 'assets'}
        result = probe(player)
        self.assertTrue(result['ready'])
        self.assertEqual(result['request'], 'fresh')
        self.assertEqual(
            result['role'],
            {'name': '真实角色', 'server_id': 10017, 'short_id': 123, 'old_server_id': None},
        )
        self.assertNotIn('must-not-output', json.dumps(result))
        self.assertNotIn('inventory', result)

    def test_incomplete_or_invalid_ids_keep_waiting(self):
        player = ClientAvatar()
        player.name, player.server_id, player.short_id = '角色', 10017, None
        self.assertFalse(probe(player)['ready'])
        player.short_id = True
        self.assertFalse(probe(player)['ready'])
        player.short_id, player.server_id = 123, 0
        self.assertFalse(probe(player)['ready'])

    def test_original_server_is_optional_and_does_not_replace_current_identity(self):
        player = ClientAvatar()
        player.name, player.server_id, player.short_id = '角色', 10017, 123
        player.old_server_id = 10022
        self.assertEqual(probe(player)['role']['old_server_id'], 10022)
        self.assertEqual(probe(player)['role']['server_id'], 10017)
        for invalid in [None, False, 0, -1, '10022']:
            player.old_server_id = invalid
            self.assertIsNone(probe(player)['role']['old_server_id'])


if __name__ == '__main__':
    unittest.main()
