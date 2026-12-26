# 验证完整正式读取器的工作台字段、错误隔离与只读边界，不使用替代拼接清单。
import json
import os
import pathlib
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

# SOURCE 使用真实 Rust include_str 顺序，包含共用寄养汇总脚本。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


class ClientAvatar:
    """只提供基础字段和奖励容器，任何游戏查询或领取方法均不可执行。"""

    def __init__(self, rewards):
        """rewards 为受控奖励；其他分类只提供最小容器以验证分类隔离。"""
        self.name = 'test-role'
        self.recordparam = {'foster-test': rewards, 'history-test': []}
        self.currency = {12345: 6}
        self.heroes = {}
        self.inventory = {}
        self.entity_get_param = Mock(side_effect=AssertionError('cannot call game getter'))
        self.get_hero_set_other_reward = Mock(side_effect=AssertionError('cannot claim'))


class WorkbenchReaderTests(unittest.TestCase):
    """通过完整脚本验证实际协议，而非仅测试独立辅助函数。"""

    def read(self, rewards, table=None, player=None):
        """rewards、table 为受控游戏容器，player 可覆盖角色；返回真实脚本结果。"""
        # script 来自真实 Rust 清单，不能与正式入口独立漂移。
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)', (SOURCE / 'lib.rs').read_text(encoding='utf-8')
        )
        script = '\n'.join((SOURCE / name).read_text(encoding='utf-8') for name in filenames)
        player = player or ClientAvatar(rewards)
        # modules 只提供已加载定义与公开配置，不允许现场导入游戏模块。
        modules = {
            'Globals': types.SimpleNamespace(player1=player),
            'com.param_def': types.SimpleNamespace(
                ParamNameDef=types.SimpleNamespace(
                    SETOTHER_REWARD='foster-test', HERO_HISTORY='history-test'
                )
            ),
            'com.data.cdata.Activity_UI': types.SimpleNamespace(data=table),
        }
        with tempfile.TemporaryDirectory(prefix='zaiji-wb-') as tmp_dir:
            namespace = {'__reader_root__': tmp_dir}
            with patch.dict(sys.modules, modules):
                exec(compile(script, '<formal-workbench-reader>', 'exec'), namespace)
            out_path = pathlib.Path(tmp_dir) / ('result-%d.json' % os.getpid())
            self.assertTrue(out_path.exists())
            self.assertEqual(list(pathlib.Path(tmp_dir).glob('*.tmp')), [])
            disk_result = json.loads(out_path.read_text(encoding='utf-8'))
        player.entity_get_param.assert_not_called()
        player.get_hero_set_other_reward.assert_not_called()
        self.assertEqual(disk_result, namespace['result'])
        return disk_result

    def test_accumulates_repeated_instances_without_preview_limit(self):
        """同一实例的多笔记录必须全部相加，不能按实例去重或受预览上限影响。"""
        # rewards 超过维护预览长度，验证正式累计基于所有奖励记录。
        rewards = [{'same-hero': [[900002, 7], [900003, 13]]} for _ in range(501)]
        result = self.read(rewards, {})
        self.assertTrue(result['ok'])
        self.assertEqual(result['unclaimed_foster_reward'], {'jade': 3507, 'energy': 6513})
        self.assertEqual(result['activity_calendar'], [])

    def test_complete_empty_reward_has_real_zeroes(self):
        """只有已经核实的空序列才能显示真实零值。"""
        self.assertEqual(self.read([], {})['unclaimed_foster_reward'], {'jade': 0, 'energy': 0})

    def test_missing_or_invalid_rewards_are_not_zero_and_other_categories_continue(self):
        """缺失、损坏和超精度累计保持 null 与分类错误，其他资产和活动继续输出。"""
        # invalid 涵盖容器、布尔、负值、小数、超出 JavaScript 安全整数与后段损坏。
        for invalid in (
            None,
            {},
            [{'h': [[900002, True]]}],
            [{'h': [[900003, -1]]}],
            [{'h': [[900002, 1.5]]}],
            [{'h': [[900002, 9007199254740992]]}],
            [{'h': [[900002, 1]]}, {'h': [[900003]]}],
        ):
            result = self.read(invalid, {})
            self.assertTrue(result['ok'])
            self.assertIsNone(result['unclaimed_foster_reward'])
            self.assertIn('unclaimed_foster_reward', result['errors'])
            self.assertEqual(result['activity_calendar'], [])
            self.assertEqual(result['items'], [{'id': 12345, 'amount': 6}])
        player = ClientAvatar([])
        player.recordparam = {'sor': []}
        self.assertIsNone(self.read([], {}, player)['unclaimed_foster_reward'])

    def test_fixed_calendar_fields_and_proxy_are_preserved(self):
        """只保留固定日程和已经确认的公共字段，不猜测账号资格或活动分类。"""

        # BindictProxy 是实机公共表代理类型的最小替身。
        class BindictProxy(dict):
            """仅支持已验证的映射操作，不执行动态游戏行为。"""

        table = BindictProxy(
            {
                1: BindictProxy(
                    {
                        'calendar_show': '1',
                        'ActivityNameForCalendar': '活动甲',
                        'StartTime': '2026|10|28|8|0',
                        'EndTime': '2026|11|10|23|59',
                    }
                ),
                2: {'calendar_show': '0', 'ActivityNameForCalendar': '隐藏项'},
            }
        )
        result = self.read([], table)
        self.assertEqual(
            result['activity_calendar'],
            [
                {
                    'id': '1',
                    'title': '活动甲',
                    'category': '活动总览',
                    'start': '2026-10-28',
                    'end': '2026-11-10',
                    'startTime': '08:00',
                    'endTime': '23:59',
                }
            ],
        )

    def test_calendar_errors_do_not_erase_income(self):
        """公共表未加载、非法日期及反向时间范围必须明确失败，不用空日历替代。"""
        # table 分别模拟缺失、损坏日期及反向起止的配置。
        for table in (
            None,
            {
                1: {
                    'calendar_show': 1,
                    'ActivityNameForCalendar': 'bad',
                    'StartTime': '2026|2|30|8|0',
                    'EndTime': '2026|3|1|8|0',
                }
            },
            {
                1: {
                    'calendar_show': 1,
                    'ActivityNameForCalendar': 'reverse',
                    'StartTime': '2026|11|11|8|0',
                    'EndTime': '2026|11|10|8|0',
                }
            },
        ):
            result = self.read([{'h': [[900002, 7]]}], table)
            self.assertEqual(result['unclaimed_foster_reward'], {'jade': 7, 'energy': 0})
            self.assertIsNone(result['activity_calendar'])
            self.assertIn('activity_calendar', result['errors'])


if __name__ == '__main__':
    unittest.main()
