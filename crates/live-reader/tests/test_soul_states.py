# 验证完整读取脚本原样带出御魂真实状态，旧对象缺失字段保持未知。
import json
import os
import pathlib
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# SOURCE 指向正式 Rust 嵌入脚本，避免测试另写简化读取流程。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


# 最小账号替身，其余分类故意缺失，验证御魂读取不受影响。
class ClientAvatar:
    # self 是匿名账号；inventory 同时包含完整和旧版御魂。
    def __init__(self):
        self.inventory = {
            'one': types.SimpleNamespace(
                uid='one',
                equipId=110006,
                suitId=300030,
                strongLevel=15,
                lock=True,
                inHero=False,
                love=True,
                garbage=False,
                baseAttrDict={'attackAdditionVal': 486},
                randomAttrDict={'speedAdditionVal': 17.1},
                rattr=[('speedAdditionVal', 1)],
                single_attr=0,
            ),
            'old': types.SimpleNamespace(uid='old', strongLevel=15),
        }
        self.recordparam = {'ccs': {'equipDrawer': [['one']]}}


# 对实际正式嵌入脚本做离线验证，不注入游戏、不写入游戏状态。
class SoulStatesTests(unittest.TestCase):
    # self 是测试上下文；检查真假状态与未知状态严格分开。
    def test_actual_fields_and_missing_remain_distinct(self):
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)',
            (SOURCE / 'lib.rs').read_text(encoding='utf-8'),
        )
        script = '\n'.join((SOURCE / name).read_text(encoding='utf-8') for name in filenames)
        with tempfile.TemporaryDirectory(prefix='匿名 测试-') as tmp_dir:
            namespace = {'__reader_root__': tmp_dir}
            with patch.dict(
                sys.modules,
                {
                    'Globals': types.SimpleNamespace(player1=ClientAvatar()),
                    'com.param_def': types.SimpleNamespace(
                        ParamNameDef=types.SimpleNamespace(CLIENT_CONFIG_SET='ccs')
                    ),
                },
            ):
                exec(compile(script, '<actual-agent>', 'exec'), namespace)
            out_path = pathlib.Path(tmp_dir) / ('result-%d.json' % os.getpid())
            saved = json.loads(out_path.read_text(encoding='utf-8'))
        rows = saved['souls']
        self.assertEqual(len(rows), 2)
        for key, value in {'lock': True, 'inHero': False, 'love': True, 'garbage': False}.items():
            self.assertIs(rows[0][key], value)
            self.assertIsNone(rows[1][key])
        self.assertEqual(rows[0]['singleAttr'], 0)
        self.assertEqual(rows[0]['randomAttrRolls'], [['speedAdditionVal', 1]])
        self.assertIs(rows[0]['inPlan'], True)
        self.assertIs(rows[1]['inPlan'], False)
        self.assertEqual(
            saved['soul_plans'],
            [{'index': 1, 'name': None, 'uids': ['one'], 'bindings': None}],
        )


if __name__ == '__main__':
    unittest.main()
