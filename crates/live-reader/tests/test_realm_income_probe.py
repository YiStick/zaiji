# 验证真实拼接探针的累计汇总、失败状态与只读边界，不连接游戏。
import json
import pathlib
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# SOURCE 与实际探针共用 Rust 嵌入清单，不能另写替代脚本。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'realm-income-probe' / 'src'


class ClientAvatar:
    """最小已登录角色；危险方法及参数查询均不得执行。"""

    def __init__(self):
        """无外部输入；同一实例的两笔奖励必须累加，不得去重。"""
        # recordparam 只有受控测试奖励；实例标识用于验证预览屏蔽。
        self.recordparam = {
            'test_income_param': [
                {'0123456789abcdef01234567': [[900002, 67], [900003, 151]]},
                {'0123456789abcdef01234567': [[900002, 67], [900003, 0]]},
            ],
            'unrelated': {'password': 'secret'},
        }

    def entity_get_param(self, parameter):
        """parameter 仅用于代码引用核对；调用此方法会使测试失败。"""
        return self.recordparam[parameter()]

    def get_hero_set_other_reward(self):
        """禁止调用的游戏领取方法替身。"""
        raise AssertionError('不能执行领取方法')


class RealmIncomeProbeTests(unittest.TestCase):
    """执行真实嵌入脚本，覆盖完整计数与未知值边界。"""

    def read_probe(self, player):
        """player 是角色替身；返回真实组合脚本原子写入的结果。"""
        # filenames、script 从 Rust 清单提取实际分片及嵌入顺序。
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)', (SOURCE / 'lib.rs').read_text(encoding='utf-8')
        )
        script = '\n'.join((SOURCE / name).read_text(encoding='utf-8') for name in filenames)
        with tempfile.TemporaryDirectory() as directory:
            # namespace、modules 只提供受控输出目录、角色、参数键和公共资源名称。
            namespace = {'__reader_root__': directory}
            modules = {
                'Globals': types.SimpleNamespace(player1=player),
                'com.param_def': types.SimpleNamespace(
                    ParamNameDef=types.SimpleNamespace(SETOTHER_REWARD='test_income_param')
                ),
                'com.data.cdata.currency': types.SimpleNamespace(
                    data={900002: {'name': '勾玉'}, 900003: {'name': '体力'}}
                ),
            }
            with patch.dict(sys.modules, modules):
                exec(compile(script, '<embedded-realm-income>', 'exec'), namespace)
            # outputs 必须只包含本次新结果，防止旧数据掩盖实际脚本失败。
            outputs = list(pathlib.Path(directory).glob('realm-income-*.json'))
            self.assertEqual(len(outputs), 1)
            return json.loads(outputs[0].read_text(encoding='utf-8'))

    def test_accumulates_repeated_instances_without_calling_game(self):
        """重复实例逐笔相加、保留真实零值，并屏蔽实例编号与无关凭据。"""
        # result 是实际探针输出；summary 是完整奖励汇总。
        result = self.read_probe(ClientAvatar())
        self.assertTrue(result['ok'])
        summary = result['unclaimed_foster_reward']
        self.assertEqual(summary['record_count'], 2)
        self.assertEqual(
            summary['totals'],
            [
                {'id': 900002, 'amount': 134, 'name': '勾玉'},
                {'id': 900003, 'amount': 151, 'name': '体力'},
            ],
        )
        self.assertNotIn('0123456789abcdef01234567', json.dumps(result))
        self.assertNotIn('secret', json.dumps(result))

    def test_sums_more_records_than_preview_limit(self):
        """完整汇总超过预览上限的 63 笔奖励，不能只合计前 40 笔。"""
        # player 使用相同实例反复寄养的受控记录，所有记录都应保留贡献。
        player = ClientAvatar()
        player.recordparam['test_income_param'] = [
            {'same-instance': [[900002, 67]]} for _ in range(63)
        ]
        summary = self.read_probe(player)['unclaimed_foster_reward']
        self.assertTrue(summary['complete'])
        self.assertEqual(summary['record_count'], 63)
        self.assertEqual(summary['totals'][0]['amount'], 4221)

    def test_empty_rewards_are_distinct_from_missing(self):
        """明确空列表成功返回零笔；缺失参数不能当作没有未领取收益。"""
        # player 先有明确空参数，再移除同一字段检查未知状态。
        player = ClientAvatar()
        player.recordparam['test_income_param'] = []
        result = self.read_probe(player)
        self.assertTrue(result['ok'])
        self.assertEqual(result['unclaimed_foster_reward']['totals'], [])
        del player.recordparam['test_income_param']
        result = self.read_probe(player)
        self.assertFalse(result['ok'])
        self.assertIsNone(result['unclaimed_foster_reward'])

    def test_invalid_amounts_do_not_report_partial_success(self):
        """负数和布尔数量均拒绝，不能返回看似完整的部分总量。"""
        for amount in (-1, True):
            # player 的第二笔故意损坏，第一笔不能作为成功结果泄露。
            player = ClientAvatar()
            player.recordparam['test_income_param'][1] = {'same-instance': [[900002, amount]]}
            result = self.read_probe(player)
            self.assertFalse(result['ok'])
            self.assertIsNone(result['unclaimed_foster_reward'])

    def test_missing_player_reports_failure(self):
        """未登录或对象类型无效时明确失败，不伪造零收益。"""
        # result 应只有失败说明，不能附带奖励汇总。
        result = self.read_probe(None)
        self.assertFalse(result['ok'])
        self.assertIsNone(result['unclaimed_foster_reward'])
        self.assertIn('ClientAvatar', result['error'])


if __name__ == '__main__':
    unittest.main()
