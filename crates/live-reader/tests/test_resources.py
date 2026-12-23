# 离线验证资源读取、限时元数据、缺失值和编号去重，不连接游戏进程。
import pathlib
import sys
import types
import unittest
from unittest.mock import Mock, patch

# SOURCE 为桥接脚本目录，测试与实际构建使用同一份源文件。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


# 资源读取规则测试；每项测试使用隔离的脚本命名空间和配置替身。
class ResourceTests(unittest.TestCase):
    # self 为测试实例；初始化辅助函数，配置缺失默认不提供名称。
    def setUp(self):
        # namespace 模拟主脚本初始化后的 Python 全局类型。
        self.namespace = {'string_types': (str,), 'numeric_types': (int, float)}
        for filename in ('probe_helpers.py', 'resources.py'):
            exec(
                compile((SOURCE / filename).read_text(encoding='utf-8'), filename, 'exec'),
                self.namespace,
            )
        # read 仅执行资源读取函数；config、package 隔离真实模块导入。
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
        # player 仅包含资源读取所需的最小字段，默认补读数量未知。
        self.player = types.SimpleNamespace(currency={}, getCurrency=Mock(return_value=None))

    # self 为测试实例；两种读取来源应使用相同的限时资料规则。
    def test_shared_timed_metadata_and_expiry(self):
        # details 是配置资料，不提供实际数量；expiry 是游戏读取的到期时间。
        details = {'name': '限时资源', 'desc': '游戏说明', 'nameDesc': '赛季版本'}
        self.config.data = {901163: details, 490017: details}
        self.player.currency = {901163: 2}
        self.player.common_currency_tlu = {'924': {'901163': 1798421174}}
        self.player.getCurrency.side_effect = lambda resource_id: (
            3 if resource_id == 490017 else None
        )
        # rows 和 diagnostic 分别验证实际资源及主字典名称诊断。
        rows, diagnostic = self.read(self.player)
        self.assertEqual(len(rows), 2)
        self.assertEqual([row['amount'] for row in rows], [2, 3])
        for row in rows:
            self.assertEqual(row['name'], '限时资源')
            self.assertEqual(row['description'], '游戏说明')
            self.assertEqual(row['variant'], '赛季版本')
        self.assertEqual(rows[0]['expiresAt'], 1798421174)
        self.assertNotIn('expiresAt', rows[1])
        self.assertEqual(diagnostic['resolved'], 1)

    # self 为测试实例；数字与字符串编号相同的稀有券不能重复查询。
    def test_existing_string_id_is_not_queried_again(self):
        self.player.currency = {'490017': 7}
        self.player.getCurrency.return_value = 0
        # rows 为实际输出，原始字符串编号和数量必须保留。
        rows, _ = self.read(self.player)
        self.assertEqual(
            [row for row in rows if str(row['id']) == '490017'], [{'id': '490017', 'amount': 7}]
        )
        self.assertNotIn(490017, [call.args[0] for call in self.player.getCurrency.call_args_list])

    # self 为测试实例；接口返回未知、布尔、负数或字符串时不补成零。
    def test_invalid_fallback_amounts_remain_unknown(self):
        self.player.getCurrency.side_effect = [None, True, -1, '3']
        self.assertEqual(self.read(self.player)[0], [])

    # self 为测试实例；配置损坏不应丢失主字典的实际数量和到期时间。
    def test_configuration_failure_preserves_raw_resources(self):
        self.config.data = None
        self.player.currency = {1: 2, 2: 3, 3: 4, 4: 5}
        self.player.common_currency_tlu = {'924': {'1': 12345}}
        # rows 保留数量，diagnostic 记录最多三个配置异常。
        rows, diagnostic = self.read(self.player)
        self.assertEqual([row['amount'] for row in rows], [2, 3, 4, 5])
        self.assertEqual(rows[0]['expiresAt'], 12345)
        self.assertEqual(len(diagnostic['errors']), 3)
        self.assertEqual(diagnostic['resolved'], 0)

    # self 为测试实例；配置不可用时保留编号，主字典缺失时报告失败。
    def test_missing_configuration_and_invalid_collection(self):
        self.package.currency = None
        self.player.currency = {123: 0}
        # rows、diagnostic 区分配置不可用与实际零数量。
        rows, diagnostic = self.read(self.player)
        self.assertEqual(rows, [{'id': 123, 'amount': 0}])
        self.assertFalse(diagnostic['config_loaded'])
        self.player.currency = None
        with self.assertRaises(TypeError):
            self.read(self.player)

    # self 为测试实例；确保源码使用 Py2.7、Py3 与 Ruff 共同兼容的 UTF-8 解码字面量，避免实机 Py2.7 匹配失效。
    def test_timed_keyword_uses_py2_compatible_unicode_literal(self):
        source = (SOURCE / 'resources.py').read_text(encoding='utf-8')
        self.assertIn("b'\\xe9\\x99\\x90\\xe6\\x97\\xb6'.decode('utf-8')", source)
        self.assertEqual(b'\xe9\x99\x90\xe6\x97\xb6'.decode('utf-8'), '限时')


if __name__ == '__main__':
    unittest.main()
