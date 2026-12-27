# 离线验证纸人手札寄养记录模块 foster_records.py 的字段解析、倒序排序与异常边界。
import pathlib
import sys
import types
import unittest
from unittest import mock

# ROOT 为读取器根目录，导入根级 foster_records 模块。
ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from foster_records import read_foster_records  # noqa: E402


class FosterRecordsTests(unittest.TestCase):
    """校验我的寄养记录、好友寄养记录、好友/结界卡映射缺失回退与结构异常。"""

    def test_reads_and_sorts_my_and_friend_records(self):
        friend_mod = types.SimpleNamespace(
            friendDataList=[
                types.SimpleNamespace(uid='u1', name='示例亲友甲', level=58),
                types.SimpleNamespace(uid='u2', name='示例亲友乙', level=60),
            ],
            globalFriendDataList=[],
            tempFriendDataList=[],
            teamFriendDataList=[],
            nearPlayerDataDict={},
        )
        card_mod = types.SimpleNamespace(
            data={
                200036: {'name': '太鼓', 'star': 6},
                200026: {'name': '斗鱼', 'star': 6},
            }
        )
        player = types.SimpleNamespace(
            papaerman_shrine_data={
                '4': {
                    'work': {
                        'recent_info': [
                            {
                                'frienduid': 'u1',
                                't': 1795800000,
                                'card_item': 200036,
                                'hreward': [[900015, 23520], [900002, 67]],
                            },
                            {
                                'frienduid': 'u-unknown',
                                't': 1795900000,
                                'card_item': 999999,
                                'hreward': [[900003, 112]],
                            },
                        ]
                    }
                },
                '5': {
                    'work': {
                        'recent_info': [
                            {'_id': 'u2', 't': 1795850000, 'card_item': 200026},
                        ]
                    }
                },
            }
        )
        with mock.patch.dict(
            sys.modules, {'com.FriendData': friend_mod, 'com.data.cdata.JJCard': card_mod}
        ):
            data = read_foster_records(player)

        self.assertEqual(len(data['my_records']), 2)
        self.assertEqual(data['my_records'][0]['uid'], 'u-unknown')
        self.assertIsNone(data['my_records'][0]['name'])
        self.assertEqual(data['my_records'][0]['energy'], 112)
        self.assertEqual(data['my_records'][1]['name'], '示例亲友甲')
        self.assertEqual(data['my_records'][1]['level'], 58)
        self.assertEqual(data['my_records'][1]['card_name'], '太鼓')
        self.assertEqual(data['my_records'][1]['card_star'], 6)
        self.assertEqual(data['my_records'][1]['jade'], 67)
        self.assertEqual(data['my_records'][1]['exp'], 23520)

        self.assertEqual(len(data['friend_records']), 1)
        self.assertEqual(data['friend_records'][0]['name'], '示例亲友乙')
        self.assertEqual(data['friend_records'][0]['card_name'], '斗鱼')
        self.assertNotIn('jade', data['friend_records'][0])

    def test_empty_and_missing_shrine_boundaries(self):
        empty_player = types.SimpleNamespace(papaerman_shrine_data={})
        self.assertEqual(
            read_foster_records(empty_player), {'my_records': [], 'friend_records': []}
        )
        # 实机允许 hreward 为空列表或缺省、card_item 为 0，不误判损坏。
        no_reward_player = types.SimpleNamespace(
            papaerman_shrine_data={
                '4': {'work': {'recent_info': [{'frienduid': 'u1', 't': 100, 'card_item': 0}]}},
                '5': {'work': {'recent_info': [{'_id': 'u2', 't': 101, 'hreward': []}]}},
            }
        )
        clean = read_foster_records(no_reward_player)
        self.assertEqual(len(clean['my_records']), 1)
        self.assertIsNone(clean['my_records'][0]['card_item_id'])
        self.assertEqual(len(clean['friend_records']), 1)

        with self.assertRaises(ValueError):
            read_foster_records(types.SimpleNamespace())
        with self.assertRaises(TypeError):
            read_foster_records(types.SimpleNamespace(papaerman_shrine_data={'4': 'bad'}))
        # M-24：recent_info 内部出现非字典条目、缺失关键字段或损坏 hreward 时必须抛错，严禁静默折叠为空数组 []。
        for bad_recent, exc_type in (
            (['not-a-dict'], TypeError),
            ([{'frienduid': 'u1'}], ValueError),
            ([{'frienduid': '   ', 't': 100}], ValueError),
            ([{'frienduid': 'u1', 't': 100, 'hreward': 'bad'}], TypeError),
            ([{'frienduid': 'u1', 't': 100, 'hreward': [[900002]]}], ValueError),
        ):
            corrupt_player = types.SimpleNamespace(
                papaerman_shrine_data={'4': {'work': {'recent_info': bad_recent}}}
            )
            with self.assertRaises(exc_type):
                read_foster_records(corrupt_player)


if __name__ == '__main__':
    unittest.main()
