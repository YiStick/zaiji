# 验证 Py2.7 字面量静态门禁、UTF-8/GBK 混合编码与非有限浮点消毒、成就徽章分块容错及 None 模块防崩。
import ast
import io
import json
import os
import pathlib
import re
import sys
import tempfile
import tokenize
import types
import unittest
from unittest.mock import patch

READER_ROOT = pathlib.Path(__file__).resolve().parents[1]
REPO_ROOT = READER_ROOT.parents[1]
AGENT_SRC = READER_ROOT / 'agent' / 'src'


def _strict_json_loads(raw_text):
    return json.loads(
        raw_text,
        parse_constant=lambda c: (_ for _ in ()).throw(ValueError('禁止非标准 JSON 常量: ' + c)),
    )


def _has_unicode_literals_future(tree):
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and node.module == '__future__':
            if any(alias.name == 'unicode_literals' for alias in node.names):
                return True
    return False


class Py27CompatAndSanitizeTests(unittest.TestCase):
    """覆盖 H-18 字面量扫描、M-32 混合编码与 NaN/代理对象消毒、M-34 分块容错与 None 模块防崩。"""

    def test_no_unprefixed_u_escape_without_unicode_literals(self):
        """全仓嵌入 Py2.7 的脚本严禁在未开启 unicode_literals 时使用无前缀 '\\u'/'\\U' 字面量。"""
        py_files = list(READER_ROOT.rglob('*.py')) + list((REPO_ROOT / 'probes').rglob('*.py'))
        self.assertGreater(len(py_files), 20)
        offenders = []
        for path in py_files:
            if 'tests' in path.parts:
                continue
            source = path.read_text(encoding='utf-8')
            tree = ast.parse(source, filename=str(path))
            if _has_unicode_literals_future(tree):
                continue
            for tok in tokenize.generate_tokens(io.StringIO(source).readline):
                if tok.type != tokenize.STRING:
                    continue
                m = re.match(r'^([a-zA-Z]*)([\'"])', tok.string)
                prefix = (m.group(1) if m else '').lower()
                if 'r' in prefix or 'u' in prefix or 'b' in prefix:
                    continue
                if re.search(r'(?<!\\)(\\\\)*\\[uU]', tok.string):
                    offenders.append('%s:%d' % (path.relative_to(REPO_ROOT), tok.start[0]))
        self.assertEqual(offenders, [])

    def test_mixed_utf8_gbk_nan_and_proxy_objects_produce_strict_json(self):
        """同一账号混合 UTF-8 与 GBK 昵称、NaN/Inf 浮点及未知代理对象时，严格写出 RFC 8259 JSON。"""
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)', (AGENT_SRC / 'lib.rs').read_text(encoding='utf-8')
        )
        script = '\n'.join((AGENT_SRC / name).read_text(encoding='utf-8') for name in filenames)

        class EngineProxy:
            pass

        class ClientAvatar:
            def __init__(self):
                # 角色名使用 GBK 字节串，式神名使用 UTF-8 字节串，模拟国服混合编码场景。
                self.name = '晴明国服'.encode('gbk')
                self.currency = {900002: 88, 490017: 1}
                h1 = types.SimpleNamespace(uid=b'h1', heroUid='h1', heroId=200, level=40, star=6)
                h1.name, h1.rarity, h1.awake, h1.lock = '不知火'.encode('utf-8'), 5, 1, True
                h1.skillList, h1.selectSkills = [(101, 5)], [101]
                self.heroes = {'h1': h1}
                s1 = types.SimpleNamespace(uid='s1', equipId=110006, suitId=300030, strongLevel=15)
                s1.name, s1.baseAttrDict = '破势'.encode('gbk'), {'attackAdditionVal': float('nan')}
                s1.randomAttrDict = {'speedAdditionVal': 16.5, 'badInf': float('inf')}
                s2 = types.SimpleNamespace(uid='s2', equipId=120006, suitId=300010, strongLevel=15)
                s2.name, s2.baseAttrDict = '招财猫'.encode('gbk'), {b'speedAdditionVal': 57}
                s2.randomAttrDict = {'attackAdditionRate': 0.03}
                self.inventory = {'s1': s1, 's2': s2}
                self.recordparam = {'ccs': {'equipDrawer': []}}
                self.prefab_info = {
                    'version': 2,
                    'prefab_teams': {
                        't1': {
                            'name': '道馆一队'.encode('gbk'),
                            'hero_list': ['h1'],
                            'yys_id': '',
                            'yys_ai_skill': {'target': EngineProxy(), 'nanVal': float('-inf')},
                            'hero_ai_skills': [2, EngineProxy(), float('nan')],
                        }
                    },
                    'prefab_team_groups': {
                        'g1': {'name': '常用'.encode('utf-8'), 'team_list': ['t1']}
                    },
                    'prefab_team_group_list': ['g1'],
                }
                self.papaerman_shrine_data = {
                    '4': {'work': {'recent_info': [{'frienduid': 'u1', 't': 100, 'card_item': 1}]}}
                }
                self.AchieveDict = None
                self.honors = [1]

        currency_mod = types.SimpleNamespace(
            data={
                490017: {'name': '限时御魂礼盒'.encode('gbk'), 'desc': '限时道具'.encode('utf-8')},
                1: {'name': '空间徽章'.encode('gbk'), 'desc': '描述', 'normal_icon': 'ic_1'},
            }
        )
        cdata = types.ModuleType('com.data.cdata')
        cdata.currency = currency_mod
        cdata.achieve_badge = types.SimpleNamespace(data={})
        friend_mod = types.SimpleNamespace(
            friendDataList=[types.SimpleNamespace(uid='u1', name='寮友甲'.encode('gbk'), level=60)]
        )
        modules = {
            'Globals': types.SimpleNamespace(player1=ClientAvatar()),
            'com': types.ModuleType('com'),
            'com.data': types.ModuleType('com.data'),
            'com.data.cdata': cdata,
            'com.FriendData': friend_mod,
            'com.data.cdata.JJCard': types.SimpleNamespace(
                data={1: {'name': '太鼓'.encode('gbk'), 'star': 6}}
            ),
            'com.param_def': types.SimpleNamespace(
                ParamNameDef=types.SimpleNamespace(CLIENT_CONFIG_SET='ccs')
            ),
        }
        with tempfile.TemporaryDirectory(prefix='混合编码-') as tmp_dir:
            with patch.dict(sys.modules, modules):
                exec(
                    compile(script, '<mixed-encoding-agent>', 'exec'), {'__reader_root__': tmp_dir}
                )
            raw_json = (pathlib.Path(tmp_dir) / ('result-%d.json' % os.getpid())).read_text('utf-8')
        parsed = _strict_json_loads(raw_json)
        self.assertTrue(parsed['ok'])
        self.assertEqual(parsed['player']['name'], '晴明国服')
        self.assertEqual(parsed['heroes'][0]['name'], '不知火')
        souls_by_uid = dict((s['uid'], s) for s in parsed['souls'])
        self.assertEqual(souls_by_uid['s1']['name'], '破势')
        self.assertIsNone(souls_by_uid['s1']['baseAttrs'])
        self.assertIsNone(souls_by_uid['s1']['randomAttrs'])
        self.assertEqual(souls_by_uid['s2']['name'], '招财猫')
        self.assertEqual(souls_by_uid['s2']['baseAttrs'], {'speedAdditionVal': 57})
        self.assertEqual(souls_by_uid['s2']['randomAttrs'], {'attackAdditionRate': 0.03})
        # 限时道具 GBK 名称仍命中限时回退补读，且组队预设未知代理对象安全降级为 None。
        timed_row = [r for r in parsed['items'] if r['id'] == 490017][0]
        self.assertEqual(timed_row['name'], '限时御魂礼盒')
        team = parsed['team_presets']['teams'][0]
        self.assertEqual(team['name'], '道馆一队')
        self.assertEqual(team['onmyojiAiSkill'], {'target': None, 'nanVal': None})
        self.assertEqual(team['heroAiSkills'], [2, None, None])
        self.assertEqual(parsed['foster_records']['my_records'][0]['name'], '寮友甲')
        # AchieveDict 未加载时仅 achievements 为 None，badges 保留且 errors['honors'] 如实报错。
        self.assertIsNone(parsed['achievements'])
        self.assertEqual(parsed['badges'][0]['name'], '空间徽章')
        self.assertIn('honors', parsed['errors'])

    def test_activity_overview_probe_survives_cached_none_modules(self):
        """sys.modules 中缓存为 None 的模块项不得触发 vars(None) 崩溃。"""
        probe_dir = READER_ROOT / 'activity-overview-probe' / 'src'
        ns = {}
        exec(compile((probe_dir / 'public_rows.py').read_text('utf-8'), '<rows>', 'exec'), ns)
        with tempfile.TemporaryDirectory(prefix='act-none-') as tmp_dir:
            ns['__reader_root__'] = tmp_dir
            with patch.dict(
                sys.modules,
                {'com.ActivityData': None, 'com.data.cdata.Activity_UI': None},
            ):
                exec(compile((probe_dir / 'probe.py').read_text('utf-8'), '<act>', 'exec'), ns)
            files = list(pathlib.Path(tmp_dir).glob('activity-overview-*.json'))
            self.assertEqual(len(files), 1)
            saved = _strict_json_loads(files[0].read_text('utf-8'))
        self.assertTrue(saved['ok'])
        self.assertNotIn('error', saved)
        self.assertEqual(saved['config_shapes'], {})


if __name__ == '__main__':
    unittest.main()
