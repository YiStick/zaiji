# 验证历史图鉴使用实际参数定义，保留空与缺失，并拒绝损坏的部分结果。
import pathlib
import sys
import types
import unittest
from unittest.mock import Mock, patch

# SOURCE 与完整读取入口共用同一份历史图鉴脚本。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src' / 'hero_collection.py'


class HeroCollectionTests(unittest.TestCase):
    """仅提供基础记录和参数替身，不调用游戏进程或真实账号。"""

    def setUp(self):
        """无外部输入；使用与游戏缩写不同的参数键验证定义映射。"""
        # namespace、read 对应实际辅助脚本及读取函数。
        namespace = {}
        exec(compile(SOURCE.read_text(encoding='utf-8'), str(SOURCE), 'exec'), namespace)
        self.read = namespace['read_collected_hero_ids']
        # modules 只提供已加载的参数定义，不伪造当前库存作为历史来源。
        self.modules = patch.dict(
            sys.modules,
            {
                'com.param_def': types.SimpleNamespace(
                    ParamNameDef=types.SimpleNamespace(HERO_HISTORY='test-history')
                ),
            },
        )
        self.modules.start()
        self.addCleanup(self.modules.stop)

    def test_keeps_history_without_current_copies_and_does_not_call_methods(self):
        """历史记录去重，当前库存和参数查询方法均不得执行。"""
        # history 保留重复以验证不会修改原记录；query 是禁止调用的方法替身。
        history = [201, 200, 201]
        query = Mock(side_effect=AssertionError('不应调用游戏方法'))
        player = types.SimpleNamespace(
            recordparam={'test-history': history}, heroes={}, entity_get_param=query
        )
        self.assertEqual(self.read(player), [200, 201])
        self.assertEqual(history, [201, 200, 201])
        query.assert_not_called()

    def test_distinguishes_empty_missing_and_invalid_container(self):
        """明确空历史返回空数组，缺失与错误容器必须抛错。"""
        # player、value 为最小角色与逐个无效容器。
        player = types.SimpleNamespace(recordparam={'test-history': []})
        self.assertEqual(self.read(player), [])
        with self.assertRaises(ValueError):
            self.read(types.SimpleNamespace(recordparam={}))
        for value in (None, {}, '200'):
            with self.assertRaises(TypeError):
                self.read(types.SimpleNamespace(recordparam={'test-history': value}))

    def test_rejects_invalid_ids_without_partial_success(self):
        """正数编号之后出现非法类型或超出前端精度的编号仍应整体失败。"""
        # invalid 覆盖布尔、零、负数、浮点、字符串及超安全整数。
        for invalid in (True, 0, -1, 1.5, '201', 9007199254740992):
            with self.assertRaises(ValueError):
                self.read(types.SimpleNamespace(recordparam={'test-history': [200, invalid]}))

    def test_missing_definition_does_not_guess_short_parameter_key(self):
        """参数定义缺失时拒绝硬编码 hh，即使候选记录存在。"""
        with patch.dict(sys.modules, {'com.param_def': None}):
            with self.assertRaises(ValueError):
                self.read(types.SimpleNamespace(recordparam={'hh': [200]}))


if __name__ == '__main__':
    unittest.main()
