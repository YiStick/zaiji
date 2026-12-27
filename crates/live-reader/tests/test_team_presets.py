# 队伍预设离线回归：仅导出预设御魂、原序分组、行动策略和缺失配置隔离。
import pathlib
import sys
import types
import unittest
from unittest.mock import patch

# SOURCE 直接读取生产嵌入脚本，避免另造一份读取规则。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent/src/team_presets.py'


class TeamPresetTests(unittest.TestCase):
    """使用受控的本地对象验证读取规则，不连接真实游戏。"""

    def setUp(self):
        """self 为测试实例；初始化当前装备与预设绑定明显不同的同名成员。"""
        # namespace 与 player 分别为真实脚本环境和受控账号。
        self.namespace = {'string_types': (str,)}
        exec(compile(SOURCE.read_text(encoding='utf-8'), str(SOURCE), 'exec'), self.namespace)
        self.player = types.SimpleNamespace(
            recordparam={
                'ccs': {
                    'equipDrawer': [['bound-1', 'bound-2']],
                    'equipDrawerYushe': [[['hero-a', 'team-a']]],
                }
            },
            heroes={
                'hero-a': types.SimpleNamespace(equips=['current-a']),
                'hero-b': types.SimpleNamespace(equips=['current-b']),
            },
            prefab_info={
                'version': 2,
                'prefab_teams': {
                    'team-a': {
                        'name': '【魂十】9s',
                        'hero_list': ['hero-a', 'hero-b'],
                        'yys_id': '',
                        'yys_ai_skill': 0,
                        'hero_ai_skills': [2, 11],
                    },
                    'team-b': {'name': '保留原名', 'hero_list': [], 'yys_id': ''},
                },
                'prefab_team_groups': {
                    'group-a': {'name': '御魂|真蛇', 'team_list': ['team-b', 'team-a']},
                    'group-b': {'name': '临时|活动', 'team_list': []},
                },
                'prefab_team_group_list': ['group-b', 'group-a'],
            },
        )
        # parameter 为游戏真实参数名契约的替身。
        self.parameter = types.SimpleNamespace(
            ParamNameDef=types.SimpleNamespace(CLIENT_CONFIG_SET='ccs')
        )

    def read(self):
        """self 为当前测试；在参数模块替身下执行真实读取函数。"""
        with patch.dict(sys.modules, {'com.param_def': self.parameter}):
            return self.namespace['read_team_presets'](self.player)

    def test_preserves_game_names_order_and_prefers_bound_equipment(self):
        """保留分组、空分组及队伍顺序，绑定装备不被当前装备覆盖。"""
        result = self.read()
        self.assertEqual([group['name'] for group in result['groups']], ['临时|活动', '御魂|真蛇'])
        self.assertEqual(result['groups'][1]['teamIds'], ['team-b', 'team-a'])
        self.assertEqual(result['teams'][0]['name'], '【魂十】9s')
        self.assertEqual(
            result['teams'][0]['loadouts']['hero-a'],
            {
                'source': 'preset',
                'uids': ['bound-1', 'bound-2'],
            },
        )
        self.assertEqual(
            result['teams'][0]['loadouts']['hero-b'],
            {
                'source': 'none',
                'uids': [],
            },
        )
        self.assertEqual(result['teams'][0]['heroAiSkills'], [2, 11])
        self.assertEqual(result['teams'][0]['onmyojiAiSkill'], 0)

    def test_empty_bound_drawer_does_not_fall_back(self):
        """明确绑定空方案时保持未装备，不错误使用式神身上的御魂。"""
        self.player.recordparam['ccs']['equipDrawer'] = [[]]
        self.assertEqual(
            self.read()['teams'][0]['loadouts']['hero-a'], {'source': 'preset', 'uids': []}
        )

    def test_unbound_presets_do_not_access_current_equipment(self):
        """没有绑定时即使角色库存对象不可用，也应明确无御魂。"""
        del self.player.heroes
        self.assertEqual(
            self.read()['teams'][0]['loadouts']['hero-b'], {'source': 'none', 'uids': []}
        )

    def test_missing_or_conflicting_bindings_stay_unknown(self):
        """绑定配置缺失或冲突时保留队伍，不伪装成未绑定。"""
        self.player.recordparam = {}
        result = self.read()
        self.assertIsNotNone(result['equipmentError'])
        self.assertEqual(
            result['teams'][0]['loadouts']['hero-a'], {'source': 'unknown', 'uids': None}
        )
        self.player.recordparam = {
            'ccs': {
                'equipDrawer': [['one'], ['two']],
                'equipDrawerYushe': [[['hero-a', 'team-a']], [['hero-a', 'team-a']]],
            }
        }
        self.assertIsNotNone(self.read()['equipmentError'])

    def test_unknown_schema_and_malformed_groups_are_not_empty_success(self):
        """新版结构不匹配或队伍分组损坏时明确失败。"""
        self.player.prefab_info['version'] = 9
        with self.assertRaises(ValueError):
            self.read()
        self.player.prefab_info['version'] = 2
        self.player.prefab_info['prefab_team_groups']['group-a']['team_list'] = None
        with self.assertRaises(ValueError):
            self.read()

    def test_hunling_is_bound_by_instance_and_onmyoji_has_no_soul_loadout(self):
        """预设契灵使用实例编号，阴阳师不再导出式神御魂配装。"""
        # team、bindings 分别为阴阳师预设和应被忽略的阴阳师御魂误绑定。
        team = self.player.prefab_info['prefab_teams']['team-a']
        team.update({'yys_id': 'role-a', 'hunling_id': 'hunling-bound'})
        bindings = self.player.recordparam['ccs']['equipDrawerYushe'][0]
        bindings.append(['role-a', 'team-a'])
        result = self.read()['teams'][0]
        self.assertEqual(result['hunlingUid'], 'hunling-bound')
        self.assertNotIn('role-a', result['loadouts'])
        self.assertIn('hero-a', result['loadouts'])

    def test_empty_and_unread_hunling_are_distinct(self):
        """空编号表示无需契灵；旧结构或未知字段不伪造空绑定。"""
        # team、value 保留三种不同的原始读取边界。
        team = self.player.prefab_info['prefab_teams']['team-a']
        self.assertNotIn('hunlingUid', self.read()['teams'][0])
        for value in (None, ''):
            team['hunling_id'] = value
            self.assertIsNone(self.read()['teams'][0]['hunlingUid'])
        team['hunling_id'] = False
        self.assertNotIn('hunlingUid', self.read()['teams'][0])

    def test_hunling_object_id_is_not_a_type_identifier(self):
        """游戏的 ObjectId 实例转换成编号，不使用契灵种类编号。"""

        class ObjectId:
            """只模拟实际字段序列化所需的 ObjectId 行为。"""

            def __str__(self):
                """self 为实例编号替身；返回匿名的具体实例编号。"""
                return 'hunling-object'

        self.player.prefab_info['prefab_teams']['team-a']['hunling_id'] = ObjectId()
        self.assertEqual(self.read()['teams'][0]['hunlingUid'], 'hunling-object')

    def test_ai_skill_dict_preserves_non_ascii_unicode_and_gbk_keys(self):
        """AI 扩展字典同时包含非 ASCII unicode、GBK bytes 与整数键时正常转换，不触发 Py2 str() 崩溃。"""
        team = self.player.prefab_info['prefab_teams']['team-a']
        team['yys_ai_skill'] = {
            '技能目标': '锁定主怪',
            '招财'.encode('gbk'): '优先'.encode('gbk'),
            3: 99,
            True: 'ignored-bool-key',
        }
        cleaned = self.read()['teams'][0]['onmyojiAiSkill']
        self.assertEqual(cleaned, {'技能目标': '锁定主怪', '招财': '优先', '3': 99})


if __name__ == '__main__':
    unittest.main()
