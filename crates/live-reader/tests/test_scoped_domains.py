# 验证 8 域局部采集（scopes-{pid}.json 与注入域）隔离跳过未选域并保留方案占用。
import json
import os
import pathlib
import re
import sys
import tempfile
import types
import unittest

SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


class _DummySoul:
    def __init__(self, uid):
        self.uid = uid
        self.equipId = 120006
        self.itemId = 300010
        self.suitId = 300010
        self.name = '招财猫'
        self.strongLevel = 15
        self.lock = True
        self.inHero = 0
        self.love = False
        self.garbage = False
        self.baseAttrDict = {'speedAdditionVal': 57.0}
        self.randomAttrDict = {'speedAdditionVal': 16.5}
        self.single_attr = None


class ClientAvatar:
    def __init__(self):
        self.id = 1001
        self.name = '晴明测试号'
        self.level = 60
        self.server_id = 10001
        self.old_server_id = 0
        self.short_id = 88888
        self.currency = {900002: 5200}
        self.inventory = {'s-1': _DummySoul('s-1')}
        self.recordparam = {
            'ccs': {
                'equipDrawer': [['s-1']],
                'equipDrawerName': ['一速招财'],
                'equipDrawerYushe': [[]],
            }
        }
        # 未勾选域故意置为异常类型，验证局部采集完全跳过未请求域。
        self.heroes = None
        self.myJiejieCardDataDict = None


def _load_embedded_script():
    filenames = re.findall(
        r'include_str!\("([^"]+\.py)"\)', (SOURCE / 'lib.rs').read_text(encoding='utf-8')
    )
    return chr(10).join((SOURCE / name).read_text(encoding='utf-8') for name in filenames)


class ScopedDomainTests(unittest.TestCase):
    def test_scoped_file_executes_only_selected_domains_and_cleans_up(self):
        script = _load_embedded_script()
        pid = os.getpid()
        param_mod = types.SimpleNamespace(
            ParamNameDef=types.SimpleNamespace(CLIENT_CONFIG_SET='ccs')
        )
        with tempfile.TemporaryDirectory() as tmp_dir:
            req_file = pathlib.Path(tmp_dir) / ('scopes-%d.json' % pid)
            req_file.write_text(
                json.dumps({'pid': pid, 'scopes': ['souls', 'resources']}), encoding='utf-8'
            )
            namespace = {'__reader_root__': tmp_dir}
            with unittest.mock.patch.dict(
                sys.modules,
                {
                    'Globals': types.SimpleNamespace(player1=ClientAvatar()),
                    'com.param_def': param_mod,
                },
            ):
                exec(compile(script, '<embedded-agent>', 'exec'), namespace)

            self.assertFalse(req_file.exists())
            out_file = pathlib.Path(tmp_dir) / ('result-%d.json' % pid)
            saved = json.loads(out_file.read_text(encoding='utf-8'))
            self.assertTrue(saved['ok'])
            self.assertEqual(saved['scopes'], ['resources', 'souls'])
            self.assertEqual(saved['player']['name'], '晴明测试号')
            self.assertEqual(saved['items'], [{'id': 900002, 'amount': 5200}])
            self.assertEqual(len(saved['souls']), 1)
            self.assertTrue(saved['souls'][0]['inPlan'])
            self.assertNotIn('heroes', saved)
            self.assertNotIn('heroes', saved['errors'])
            self.assertNotIn('realm_cards', saved)
            self.assertNotIn('soul_plans', saved)


if __name__ == '__main__':
    unittest.main()
