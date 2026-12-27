# 离线验证签到进度（sign_progress.py）与永久成就/空间徽章（honors.py）边缘与异常回退，不连接游戏进程。
import pathlib
import sys
import types
import unittest
from unittest.mock import Mock, patch

# SOURCE 为桥接脚本源码目录，测试直接加载与运行态同一份脚本。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


# 签到与鬼武达摩进度读取边缘测试。
class SignProgressTests(unittest.TestCase):
    # self 为测试实例；构建独立命名空间与 com.param_def 替身。
    def setUp(self):
        self.namespace = {'string_types': (str,), 'numeric_types': (int, float)}
        exec(
            compile(
                (SOURCE / 'sign_progress.py').read_text(encoding='utf-8'),
                'sign_progress.py',
                'exec',
            ),
            self.namespace,
        )
        self.total_sign_days = self.namespace['total_sign_days']
        self.guiwu_sign_days = self.namespace['guiwu_sign_days']
        param_mod = types.ModuleType('com.param_def')
        param_mod.ParamNameDef = types.SimpleNamespace(ONCE_DAY_SIGN='ONCE_DAY_SIGN')
        self.modules = patch.dict(
            sys.modules,
            {'com': types.ModuleType('com'), 'com.param_def': param_mod},
        )
        self.modules.start()
        self.addCleanup(self.modules.stop)

    # self 为测试实例；校验纯只读读取 recordparam（绝不调 entity_get_param）及边缘回退 None。
    def test_total_sign_days_valid_and_invalid_inputs(self):
        for raw, expected in [
            ({'signtotal': 0}, 0),
            ({'signtotal': 1865}, 1865),
            ({'signtotal': True}, None),
            ({'signtotal': False}, None),
            ({'signtotal': -1}, None),
            ({'signtotal': '100'}, None),
            ({}, None),
            ('not-a-dict', None),
            (None, None),
        ]:
            forbidden = Mock(side_effect=AssertionError('sign_progress 严禁调用 entity_get_param'))
            player = types.SimpleNamespace(
                recordparam={'ONCE_DAY_SIGN': raw}, entity_get_param=forbidden
            )
            self.assertEqual(self.total_sign_days(player), expected)
            forbidden.assert_not_called()

        broken = types.SimpleNamespace(
            recordparam=None,
            entity_get_param=Mock(side_effect=AssertionError('不应调用游戏方法')),
        )
        self.assertIsNone(self.total_sign_days(broken))

    # self 为测试实例；校验鬼武达摩周期取模及起点非法、缺记录、倒挂、异常等回退边界。
    def test_guiwu_sign_days_modulo_and_edge_fallbacks(self):
        cases = [
            ({'signtotal': 1500}, {'guiwu_damo_info_dict': {'begin_sign': 1500}}, 0),
            ({'signtotal': 1865}, {'guiwu_damo_info_dict': {'begin_sign': 1500}}, 0),
            ({'signtotal': 1866}, {'guiwu_damo_info_dict': {'begin_sign': 1500}}, 1),
            ({'signtotal': 1499}, {'guiwu_damo_info_dict': {'begin_sign': 1500}}, None),
            ({'signtotal': 1600}, {'guiwu_damo_info_dict': {'begin_sign': 1499}}, None),
            ({'signtotal': 1600}, {'guiwu_damo_info_dict': {'begin_sign': True}}, None),
            ({'signtotal': 1600}, {'guiwu_damo_info_dict': {'begin_sign': '1500'}}, None),
            ({'signtotal': 1600}, {'guiwu_damo_info_dict': 'bad'}, None),
            ({'signtotal': None}, {'guiwu_damo_info_dict': {'begin_sign': 1500}}, None),
            ({'signtotal': 1600}, {}, None),
        ]
        for sign_info, extra_record, expected in cases:
            merged = dict(extra_record)
            merged['ONCE_DAY_SIGN'] = sign_info
            forbidden = Mock(side_effect=AssertionError('sign_progress 严禁调用 entity_get_param'))
            player = types.SimpleNamespace(
                entity_get_param=forbidden,
                recordparam=merged,
            )
            self.assertEqual(self.guiwu_sign_days(player), expected)
            forbidden.assert_not_called()

        bad_record = types.SimpleNamespace(
            entity_get_param=Mock(side_effect=AssertionError('不应调用游戏方法')),
            recordparam=None,
        )
        self.assertIsNone(self.guiwu_sign_days(bad_record))


# 永久成就与角色空间徽章读取边缘测试。
class HonorsTests(unittest.TestCase):
    # self 为测试实例；加载 probe_helpers 与 honors，隔离 com.data.cdata 配置替身。
    def setUp(self):
        self.namespace = {'string_types': (str,), 'numeric_types': (int, float)}
        for filename in ('probe_helpers.py', 'honors.py'):
            exec(
                compile((SOURCE / filename).read_text(encoding='utf-8'), filename, 'exec'),
                self.namespace,
            )
        self.read_honors = self.namespace['read_honors']
        self.read_achievements = self.namespace['read_achievements']
        self.read_badges = self.namespace['read_badges']
        self.currency = types.SimpleNamespace(data={})
        self.achieve_badge = types.SimpleNamespace(data={})
        cdata = types.ModuleType('com.data.cdata')
        cdata.currency = self.currency
        cdata.achieve_badge = self.achieve_badge
        self.modules = patch.dict(
            sys.modules,
            {
                'com': types.ModuleType('com'),
                'com.data': types.ModuleType('com.data'),
                'com.data.cdata': cdata,
            },
        )
        self.modules.start()
        self.addCleanup(self.modules.stop)

    # self 为测试实例；校验畸形奖励项跳过、缺失配置保留编号与布尔/标量归一化。
    def test_achievements_rewards_and_missing_configs(self):
        self.currency.data = {900002: {'name': '勾玉'}}
        good = types.SimpleNamespace(
            persistentDict={'title': '初入平安京', 'content': '完成新手引导', 'achieve_points': 10},
            rewardlist=[(900002, 50), [999999, 1], ('only-one',), 'bad-reward', None],
            isfinish=1,
            isgetreward=0,
            curCount=3,
            totalCount=5,
        )
        empty = types.SimpleNamespace(
            persistentDict=None,
            rewardlist=None,
            curCount=None,
            totalCount=None,
        )
        player = types.SimpleNamespace(AchieveDict={False: {101: good, 102: empty}}, honors=[])
        achievements, badges = self.read_honors(player)
        self.assertEqual(badges, [])
        self.assertEqual(len(achievements), 2)
        self.assertEqual(
            achievements[0],
            {
                'id': 101,
                'name': '初入平安京',
                'description': '完成新手引导',
                'finished': True,
                'claimed': False,
                'current': 3,
                'total': 5,
                'points': 10,
                'rewards': [
                    {'id': 900002, 'name': '勾玉', 'amount': 50},
                    {'id': 999999, 'name': None, 'amount': 1},
                ],
            },
        )
        # 缺失 isfinish / isgetreward 字段时必须诚实返回 None（未知），绝不伪造 False；未加载 False 键时必须抛错。
        self.assertIsNone(achievements[1]['finished'])
        self.assertIsNone(achievements[1]['claimed'])
        self.assertEqual(achievements[1]['rewards'], [])
        with self.assertRaises(ValueError):
            self.read_achievements(types.SimpleNamespace(AchieveDict={}))

    # self 为测试实例；校验徽章名称/描述回退到 currency 配置、缺失 honors_detail 与畸形明细。
    def test_badges_fallback_and_honors_detail_edges(self):
        self.achieve_badge.data = {
            1: {'name': '名士印记', 'type_name': '斗技', 'desc_zone': '空间展示描述'},
            2: {'type_name': '应援'},
        }
        self.currency.data = {
            1: {'name': '物品名', 'desc': '物品描述', 'normal_icon': 'icon_1'},
            2: {'name': '应援徽章', 'desc': '应援描述', 'normal_icon': 'icon_2'},
        }
        player = types.SimpleNamespace(
            AchieveDict={False: {}},
            honors=[1, 2, 999],
            honors_detail={'1': {'dojo_id': 330}, '2': 'not-a-dict'},
        )
        _, badges = self.read_honors(player)
        self.assertEqual(badges[0]['name'], '名士印记')
        self.assertEqual(badges[0]['description'], '空间展示描述')
        self.assertEqual(badges[0]['supportId'], 330)
        self.assertEqual(badges[0]['iconName'], 'icon_1')
        self.assertEqual(badges[1]['name'], '应援徽章')
        self.assertEqual(badges[1]['description'], '应援描述')
        self.assertIsNone(badges[1]['supportId'])
        self.assertEqual(
            badges[2],
            {
                'id': 999,
                'supportId': None,
                'name': None,
                'category': None,
                'description': None,
                'iconName': None,
            },
        )

        # honors_detail 非字典或缺失时不应抛错，supportId 统一保留 None。
        no_detail_player = types.SimpleNamespace(honors=[1], honors_detail='bad')
        badges_bad = self.read_badges(no_detail_player)
        self.assertIsNone(badges_bad[0]['supportId'])


if __name__ == '__main__':
    unittest.main()
