# 离线验证独立寄养奖励模块 foster_rewards.py 的累加完整性、越界保护与参数缺失边界。
import pathlib
import sys
import types
import unittest
from unittest.mock import patch

# ROOT 为读取器根目录，导入根级 foster_rewards 模块。
ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from foster_rewards import _zaiji_sum_foster_rewards, read_foster_income  # noqa: E402


# 寄养奖励累加与精确读取测试。
class FosterRewardsTests(unittest.TestCase):
    # self 为测试实例；校验多记录多分组累加、同式神不合并、零值与空序列处理。
    def test_sum_foster_rewards_complete_and_empty(self):
        self.assertEqual(
            _zaiji_sum_foster_rewards([]),
            {'record_count': 0, 'group_count': 0, 'complete': True, 'totals': []},
        )
        # 两条记录重复包含同资源且含 0 数量，均应完整计入并按 id 升序返回。
        rewards = [
            {'hero_a': [(900003, 25), (900002, 10)], 'hero_b': [[900002, 0]]},
            {'hero_a': [(900002, 15), (900001, 500)]},
        ]
        summary = _zaiji_sum_foster_rewards(rewards)
        self.assertEqual(summary['record_count'], 2)
        self.assertEqual(summary['group_count'], 3)
        self.assertTrue(summary['complete'])
        self.assertEqual(
            summary['totals'],
            [
                {'id': 900001, 'amount': 500},
                {'id': 900002, 'amount': 25},
                {'id': 900003, 'amount': 25},
            ],
        )

    # self 为测试实例；校验任一结构损坏、布尔、负值、非正编号或超安全整数上限均拒绝返回。
    def test_sum_foster_rewards_rejects_corrupted_inputs(self):
        for bad_type in [
            None,
            {},
            'str',
            123,
            ['not-dict'],
            [{'h': 'not-list'}],
            [{'h': [(1,)]}],
            [{'h': [(1, 2, 3)]}],
        ]:
            with self.assertRaises(TypeError):
                _zaiji_sum_foster_rewards(bad_type)

        for bad_val in [
            [{'h': [(True, 10)]}],
            [{'h': [(0, 10)]}],
            [{'h': [(-1, 10)]}],
            [{'h': [('900002', 10)]}],
            [{'h': [(900002, False)]}],
            [{'h': [(900002, -5)]}],
            [{'h': [(900002, 1.5)]}],
            [{'h': [(900002, 9007199254740991), (900002, 1)]}],
        ]:
            with self.assertRaises(ValueError):
                _zaiji_sum_foster_rewards(bad_val)

    # self 为测试实例；校验 read_foster_income 正常提取勾玉/体力与缺失定义或参数时明确抛错。
    def test_read_foster_income_valid_and_error_boundaries(self):
        param_mod = types.ModuleType('com.param_def')
        param_mod.ParamNameDef = types.SimpleNamespace(SETOTHER_REWARD='SETOTHER_REWARD')

        # 缺少 com.param_def 定义时抛 ValueError。
        with patch.dict(sys.modules, {'com.param_def': None}):
            with self.assertRaises(ValueError):
                read_foster_income(types.SimpleNamespace(recordparam={'SETOTHER_REWARD': []}))

        with patch.dict(sys.modules, {'com.param_def': param_mod}):
            # 缺少 recordparam 或缺少 SETOTHER_REWARD 键不得回退为空列表。
            for bad_player in [
                types.SimpleNamespace(),
                types.SimpleNamespace(recordparam=None),
                types.SimpleNamespace(recordparam={}),
            ]:
                with self.assertRaises(ValueError):
                    read_foster_income(bad_player)

            # 完整空列表确认为零；仅含其他资源时勾玉/体力确认为零；正常含勾玉和体力准确累加。
            empty_player = types.SimpleNamespace(recordparam={'SETOTHER_REWARD': []})
            self.assertEqual(read_foster_income(empty_player), {'jade': 0, 'energy': 0})

            full_player = types.SimpleNamespace(
                recordparam={
                    'SETOTHER_REWARD': [
                        {'g1': [(900002, 68), (900001, 1000)]},
                        {'g2': [(900003, 96), (900002, 32)]},
                    ]
                }
            )
            self.assertEqual(read_foster_income(full_player), {'jade': 100, 'energy': 96})

            # 损坏记录必须透传异常，不静默返回零。
            corrupt_player = types.SimpleNamespace(
                recordparam={'SETOTHER_REWARD': [{'g1': [(900002, -1)]}]}
            )
            with self.assertRaises(ValueError):
                read_foster_income(corrupt_player)


if __name__ == '__main__':
    unittest.main()
