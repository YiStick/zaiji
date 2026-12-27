# 离线验证纯字典资源读取、限时元数据、缺失值、无异线程方法调用与 sys.modules 双路径查找。
import pathlib
import sys
import types
import unittest
from unittest.mock import Mock, patch

SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


class ResourceTests(unittest.TestCase):
    def setUp(self):
        self.namespace = {'string_types': (str,), 'numeric_types': (int, float)}
        for filename in ('probe_helpers.py', 'resources.py'):
            exec(
                compile((SOURCE / filename).read_text(encoding='utf-8'), filename, 'exec'),
                self.namespace,
            )
        self.read = self.namespace['read_resources']
        self.config = types.SimpleNamespace(data={})
        self.package = types.ModuleType('com.data.cdata')
        self.package.currency = self.config
        self.modules = patch.dict(
            sys.modules,
            {
                'com': types.ModuleType('com'),
                'com.data': types.ModuleType('com.data'),
                'com.data.cdata': self.package,
            },
        )
        self.modules.start()
        self.addCleanup(self.modules.stop)
        self.forbidden_get = Mock(
            side_effect=AssertionError('resources.py 严禁在异线程调用 player.getCurrency')
        )
        self.player = types.SimpleNamespace(currency={}, getCurrency=self.forbidden_get)

    def test_shared_timed_metadata_expiry_and_never_calls_get_currency(self):
        details = {'name': '限时资源', 'desc': '游戏说明', 'nameDesc': '赛季版本'}
        self.config.data = {901163: details, 490017: details}
        self.player.currency = {901163: 2, 490017: 3}
        self.player.common_currency_tlu = {'924': {'901163': 1798421174}}
        rows, diagnostic = self.read(self.player)
        self.forbidden_get.assert_not_called()
        self.assertEqual(len(rows), 2)
        self.assertEqual([row['amount'] for row in rows], [2, 3])
        for row in rows:
            self.assertEqual(row['name'], '限时资源')
            self.assertEqual(row['description'], '游戏说明')
            self.assertEqual(row['variant'], '赛季版本')
        self.assertEqual(rows[0]['expiresAt'], 1798421174)
        self.assertNotIn('expiresAt', rows[1])
        self.assertEqual(diagnostic['resolved'], 2)

    def test_missing_tickets_in_currency_stay_absent_without_calling_game_methods(self):
        self.player.currency = {'900002': 88}
        rows, _ = self.read(self.player)
        self.forbidden_get.assert_not_called()
        self.assertEqual(rows, [{'id': '900002', 'amount': 88}])

    def test_resolves_direct_submodule_entry_in_sys_modules(self):
        direct_mod = types.SimpleNamespace(data={900002: {'name': '勾玉'}})
        self.package.currency = None
        with patch.dict(sys.modules, {'com.data.cdata.currency': direct_mod}):
            self.player.currency = {900002: 10}
            rows, diagnostic = self.read(self.player)
        self.assertTrue(diagnostic['config_loaded'])
        self.assertEqual(rows, [{'id': 900002, 'amount': 10, 'name': '勾玉'}])

    def test_configuration_failure_preserves_raw_resources(self):
        self.config.data = None
        self.player.currency = {1: 2, 2: 3, 3: 4, 4: 5}
        self.player.common_currency_tlu = {'924': {'1': 12345}}
        rows, diagnostic = self.read(self.player)
        self.assertEqual([row['amount'] for row in rows], [2, 3, 4, 5])
        self.assertEqual(rows[0]['expiresAt'], 12345)
        self.assertEqual(len(diagnostic['errors']), 3)
        self.assertEqual(diagnostic['resolved'], 0)

    def test_missing_configuration_and_invalid_collection(self):
        self.package.currency = None
        self.player.currency = {123: 0}
        rows, diagnostic = self.read(self.player)
        self.assertEqual(rows, [{'id': 123, 'amount': 0}])
        self.assertFalse(diagnostic['config_loaded'])
        self.player.currency = None
        with self.assertRaises(TypeError):
            self.read(self.player)

    def test_timed_keyword_uses_py2_compatible_unicode_literal(self):
        source = (SOURCE / 'resources.py').read_text(encoding='utf-8')
        self.assertIn("b'\\xe9\\x99\\x90\\xe6\\x97\\xb6'.decode('utf-8')", source)
        self.assertEqual(b'\xe9\x99\x90\xe6\x97\xb6'.decode('utf-8'), '限时')


if __name__ == '__main__':
    unittest.main()
