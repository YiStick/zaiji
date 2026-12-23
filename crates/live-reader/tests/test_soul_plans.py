# 验证完整御魂方案库保留独立配装、空位、槽序和队伍绑定。
import pathlib
import sys
import types
import unittest
from unittest.mock import patch

# SOURCE 是正式读取实现，不维护测试版方案扫描逻辑。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent/src/team_presets.py'


class SoulPlansTests(unittest.TestCase):
    """使用匿名方案库验证只读提取，不连接游戏，不调用会保存的配置方法。"""

    def setUp(self):
        """self 为测试上下文；初始化原始脚本和游戏配置常量。"""
        self.namespace = {'string_types': (str,)}
        exec(compile(SOURCE.read_text(encoding='utf-8'), str(SOURCE), 'exec'), self.namespace)
        self.parameter = types.SimpleNamespace(
            ParamNameDef=types.SimpleNamespace(CLIENT_CONFIG_SET='ccs')
        )

    def test_all_drawers_include_unbound_and_partial_plans(self):
        """self 为上下文；验证空槽跳过、重复引用、部分配装及各自的绑定。"""
        player = types.SimpleNamespace(
            recordparam={
                'ccs': {
                    'equipDrawer': [
                        ['bound', 'shared'],
                        [],
                        ['independent', 'shared'],
                        ['partial', '', None],
                        ['', None],
                    ],
                    'equipDrawerName': ['方案原名', '', '', None, '空'],
                    'equipDrawerYushe': [[['hero', 'team']], [], [], 'bad', []],
                }
            }
        )
        with patch.dict(sys.modules, {'com.param_def': self.parameter}):
            self.assertEqual(
                self.namespace['saved_soul_plans'](player),
                [
                    {
                        'index': 1,
                        'name': '方案原名',
                        'uids': ['bound', 'shared'],
                        'bindings': [{'heroUid': 'hero', 'teamId': 'team'}],
                    },
                    {
                        'index': 3,
                        'name': '',
                        'uids': ['independent', 'shared'],
                        'bindings': [],
                    },
                    {
                        'index': 4,
                        'name': None,
                        'uids': ['partial', None, None],
                        'bindings': None,
                    },
                    {'index': 5, 'name': '空', 'uids': [None, None], 'bindings': []},
                ],
            )

    def test_missing_or_invalid_drawers_are_unknown_not_empty(self):
        """self 为上下文；缺失、损坏结构和非法标识都不可误判为未在方案中。"""
        for config in [
            {},
            {'equipDrawer': None},
            {'equipDrawer': 'bad'},
            {'equipDrawer': [123]},
            {'equipDrawer': [[123]]},
            {'equipDrawer': [['one'] * 7]},
        ]:
            with self.subTest(config=config):
                with patch.dict(sys.modules, {'com.param_def': self.parameter}):
                    with self.assertRaises(ValueError):
                        self.namespace['saved_soul_plans'](
                            types.SimpleNamespace(recordparam={'ccs': config})
                        )

    def test_known_empty_plan_library_is_empty(self):
        """self 为上下文；空方案库与读取失败严格分开。"""
        with patch.dict(sys.modules, {'com.param_def': self.parameter}):
            self.assertEqual(
                self.namespace['saved_soul_plans'](
                    types.SimpleNamespace(recordparam={'ccs': {'equipDrawer': []}})
                ),
                [],
            )


if __name__ == '__main__':
    unittest.main()
