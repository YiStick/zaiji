# 验证轻量绑定探测只认可完整 ClientAvatar 身份，不读取或输出账号资产和凭据。
import contextlib
import io
import json
import pathlib
import sys
import types
import unittest
from unittest.mock import patch

# 从维护的探测脚本读取真实代码，使用内存文件替换游戏输出。
SCRIPT = (pathlib.Path(__file__).parents[1] / 'identity-agent/src/identity.py').read_text(
    encoding='utf-8'
)


# 模拟已由完整读取器验证的游戏角色类型。
class ClientAvatar:
    pass


# 执行实际探测脚本，文件和 Globals 都使用受控替身。
def probe(player):
    output = io.StringIO()

    @contextlib.contextmanager
    def open_file(path, mode):
        if mode == 'r':
            yield io.StringIO('{"request":"fresh"}')
        else:
            yield output

    module = types.SimpleNamespace(player1=player)
    with patch.dict(sys.modules, {'Globals': module}), patch('builtins.open', open_file):
        exec(compile(SCRIPT, 'identity.py', 'exec'), {'__reader_root__': 'C:/用户/读取 测试'})
    return json.loads(output.getvalue())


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
