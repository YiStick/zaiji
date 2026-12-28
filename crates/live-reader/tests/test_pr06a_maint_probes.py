# -*- coding: utf-8 -*-
# PR-06A 双极回归测试（二）：验证 4 个维护探针与活动概览探针的 GBK/NaN 顶层递归消毒、包级 __dict__ 只读查找与 sys.modules 字节键遍历。
import json
import os
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

READER_ROOT = pathlib.Path(__file__).resolve().parents[1]
REPO_ROOT = READER_ROOT.parents[1]


def _strict_loads(raw_text):
    return json.loads(
        raw_text,
        parse_constant=lambda c: (_ for _ in ()).throw(ValueError('非标准 JSON 常量: ' + c)),
    )


class Pr06aMaintenanceProbesTests(unittest.TestCase):
    """覆盖 M-27 与 L-07 的正反双极断言。"""

    def test_maintenance_probes_sanitize_gbk_nan_and_avoid_pkg_getattr_trap(self):
        """4 个维护探针遇 GBK 字节串、NaN 及包级惰性 __getattr__ 陷阱时写出严格 JSON 且不触发惰性加载。"""

        class LazyCdataPkg(types.ModuleType):
            def __getattr__(self, name):
                raise AssertionError('严禁触发包级 __getattr__: ' + str(name))

        lazy_pkg = LazyCdataPkg('com.data.cdata')
        lazy_pkg.__dict__['clubid'] = types.SimpleNamespace(
            data={
                b'101': {'name': '应援蛙'.encode('gbk'), 'icon': b'frog_101', 'bad': float('nan')}
            }
        )
        lazy_pkg.__dict__['head_skin'] = types.SimpleNamespace(
            data={1: {'name': '月见框'.encode('gbk')}}
        )

        class ClientAvatar(types.SimpleNamespace):
            pass

        player = ClientAvatar(
            headIcon={b'k': 1},
            headSkin=1,
            recordparam={'prefab_gbk': '斗技预设'.encode('gbk'), 'yunshi_1': float('nan')},
            buy_info={'901114': 1},
            currency={901114: 1},
            AchieveDict={},
            heroTeamPrefabGroup={},
            heroTeamPrefabs={},
        )

        with tempfile.TemporaryDirectory(prefix='maint-probes-') as tmp_dir:
            sub = pathlib.Path(tmp_dir) / 'sub'
            sub.mkdir()
            with patch.dict(
                sys.modules,
                {'Globals': types.SimpleNamespace(player1=player), 'com.data.cdata': lazy_pkg},
                clear=False,
            ):
                sys.modules.pop('com.data.cdata.clubid', None)
                sys.modules.pop('com.data.cdata.head_skin', None)
                for src, key, root_val in (
                    (READER_ROOT / 'honor-probe/src/probe.py', '__probe_root__', str(sub)),
                    (REPO_ROOT / 'probes/avatar-probe/src/probe.py', '__probe_root__', tmp_dir),
                    (READER_ROOT / 'team-preset-probe/src/probe.py', '__reader_root__', tmp_dir),
                ):
                    exec(compile(src.read_text('utf-8'), str(src), 'exec'), {key: root_val})
                mf_ns = {'__probe_root__': tmp_dir}
                for mf_file in ('helpers.py', 'probe.py'):
                    src = REPO_ROOT / 'probes/monthly-fortune-probe/src' / mf_file
                    exec(compile(src.read_text('utf-8'), mf_file, 'exec'), mf_ns)
            pid = os.getpid()
            honor_data = _strict_loads(
                (pathlib.Path(tmp_dir) / 'support-images-v30.json').read_text('utf-8')
            )
            av_data = _strict_loads(
                (pathlib.Path(tmp_dir) / ('avatar-probe-%d.json' % pid)).read_text('utf-8')
            )
            tp_data = _strict_loads(
                (pathlib.Path(tmp_dir) / ('team-presets-%d.json' % pid)).read_text('utf-8')
            )
            mf_data = _strict_loads(
                (pathlib.Path(tmp_dir) / ('monthly-fortune-probe-%d.json' % pid)).read_text('utf-8')
            )
            self.assertEqual(list(pathlib.Path(tmp_dir).glob('*.tmp')), [])
        self.assertEqual(honor_data[0]['name'], '应援蛙')
        self.assertTrue(av_data['ok'] and tp_data['ok'] and mf_data['ok'])

    def test_activity_overview_probe_reads_non_ascii_bytes_module_keys(self):
        """activity-overview-probe 原生键值对遍历 sys.modules，字节型非 ASCII 模块键不漏检。"""
        probe_dir = READER_ROOT / 'activity-overview-probe' / 'src'
        ns = {}
        exec(compile((probe_dir / 'public_rows.py').read_text('utf-8'), '<rows>', 'exec'), ns)
        raw_mod_key = 'com.data.cdata.activity_国服活动'.encode('gbk')
        fake_mod = types.ModuleType('act_gbk')
        fake_mod.data = {1: {'name': '夏日祭'.encode('gbk')}}
        with tempfile.TemporaryDirectory(prefix='act-bytes-') as tmp_dir:
            ns['__reader_root__'] = tmp_dir
            with patch.dict(sys.modules, {raw_mod_key: fake_mod}):
                exec(compile((probe_dir / 'probe.py').read_text('utf-8'), '<act>', 'exec'), ns)
            files = list(pathlib.Path(tmp_dir).glob('activity-overview-*.json'))
            saved = _strict_loads(files[0].read_text('utf-8'))
        self.assertIn('com.data.cdata.activity_国服活动', saved['config_shapes'])


if __name__ == '__main__':
    unittest.main()
