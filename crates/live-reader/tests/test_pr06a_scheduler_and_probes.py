# -*- coding: utf-8 -*-
# PR-06A 双极回归测试（一）：验证实机 StrictEngineMock 异线程定位 Fail-Closed、零 _DummyThread 泄漏、主线程重验及子探针零方法调用。
import json
import pathlib
import sys
import tempfile
import threading
import types
import unittest
from unittest.mock import Mock, patch

try:
    import thread as _raw_thread
except ImportError:
    import _thread as _raw_thread

sys.path.insert(0, pathlib.Path(__file__).parent.as_posix())
from location_support import clear_store, game, run  # noqa: E402
from strict_engine_mock import build_strict_neox_cc_module  # noqa: E402

READER_ROOT = pathlib.Path(__file__).resolve().parents[1]


def _strict_loads(raw_text):
    return json.loads(
        raw_text,
        parse_constant=lambda c: (_ for _ in ()).throw(ValueError('非标准 JSON 常量: ' + c)),
    )


class Pr06aSchedulerAndReadonlyProbeTests(unittest.TestCase):
    """覆盖 H-07 Step 1、H-12 与 L-08 的正反双极断言。"""

    def setUp(self):
        self.addCleanup(clear_store)

    def test_strict_neox_cc_blocks_off_thread_apply_and_restore_without_dummy_thread_leak(self):
        """实机 NeoX cc.Director 无 getScheduler 时，异线程 apply/restore 必须 Fail-Closed 零写零发包且零 _DummyThread 泄漏。"""
        win, lbs, modules = game(lbs=(121.0, 30.0), self_pos=(31.2, 121.4))
        modules['cc'] = build_strict_neox_cc_module()
        active_before = len(threading._active)
        results = []
        done_lock = _raw_thread.allocate_lock()
        done_lock.acquire()

        def raw_remote_entry():
            try:
                results.append(run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules))
                results.append(run({'action': 'restore'}, modules))
                results.append(run({'action': 'probe'}, modules))
                results.append(run({'action': 'status', 'lat': 39.9, 'lng': 116.4}, modules))
            finally:
                done_lock.release()

        _raw_thread.start_new_thread(raw_remote_entry, ())
        done_lock.acquire()
        self.assertEqual(len(threading._active), active_before)
        self.assertEqual(
            [r['status'] for r in results],
            ['scheduler-unavailable', 'scheduler-unavailable', 'ok', 'ok'],
        )
        self.assertEqual(win.win32_pos, (121.4, 31.2))
        self.assertEqual(lbs.login_lbs_king_location, (121.0, 30.0))
        self.assertEqual(modules['com.JiejieData'].jj_self_pos, (31.2, 121.4))
        self.assertEqual(modules['Globals']._test_synced, [])

    def test_main_thread_rechecks_locate_when_module_unloads_before_callback(self):
        """异线程排队至主线程回调期间若定位模块被卸载，主线程重验 locate() 返回 unsupported。"""
        _win, _lbs, modules = game()

        def unload_then_run(fn):
            sys.modules.pop('com.JiejieData', None)
            fn()

        modules['cc'] = types.SimpleNamespace(
            Director=types.SimpleNamespace(
                getInstance=lambda: types.SimpleNamespace(
                    getScheduler=lambda: types.SimpleNamespace(
                        performFunctionInCocosThread=unload_then_run
                    )
                )
            )
        )
        out = []
        worker = threading.Thread(
            target=lambda: out.append(run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules))
        )
        worker.start()
        worker.join()
        self.assertEqual(out[0]['status'], 'unsupported')

    def test_inspect_collection_and_realm_card_probe_never_call_game_methods(self):
        """inspect-collection 与 realm-card-probe 仅访问静态 data 字典，调用游戏方法即失败。"""
        trap_skill = Mock(side_effect=AssertionError('严禁调用 skills.getSkillData'))
        skill_mod = types.SimpleNamespace(
            getSkillData=trap_skill,
            data={2731: {1: {'skill_name': '天照神光'.encode('gbk'), 'icon': b'ic_2731'}}},
        )
        inspect_src = (READER_ROOT / 'inspect-collection/src/probe.py').read_text('utf-8')
        with tempfile.TemporaryDirectory(prefix='sk-probe-') as tmp_dir:
            sub = pathlib.Path(tmp_dir) / 'sub'
            sub.mkdir()
            with patch.dict(sys.modules, {'com.data.cdata.skill': skill_mod}):
                exec(compile(inspect_src, '<inspect>', 'exec'), {'__probe_root__': str(sub)})
            trap_skill.assert_not_called()
            saved_sk = _strict_loads(
                (pathlib.Path(tmp_dir) / 'skill-icon-probe.json').read_text('utf-8')
            )
        self.assertEqual(saved_sk['2731']['skill_name'], '天照神光')

        trap_icon = Mock(side_effect=AssertionError('严禁调用 ui.ItemIcon.getItemIconPathByItemId'))
        rc_src = (READER_ROOT / 'realm-card-probe/src/probe.py').read_text('utf-8')
        with tempfile.TemporaryDirectory(prefix='rc-probe-') as tmp_dir:
            sub = pathlib.Path(tmp_dir) / 'sub'
            sub.mkdir()
            export_dir = pathlib.Path(tmp_dir) / 'realm-card-export-v1'
            export_dir.mkdir()
            (export_dir / 'request.json').write_text(
                json.dumps([{'id': 501, 'name': '太鼓', 'star': 6}]), encoding='utf-8'
            )
            mods = {
                'ui.ItemIcon': types.SimpleNamespace(getItemIconPathByItemId=trap_icon),
                'com.data.cdata.JJCard': types.SimpleNamespace(
                    data={501: {'name': '太鼓'.encode('gbk'), 'star': 6}}
                ),
                'com.data.cdata.item': types.SimpleNamespace(
                    data={501: {'icon': 'icon/item/taigu.png'.encode('gbk')}}
                ),
            }
            with patch.dict(sys.modules, mods):
                exec(compile(rc_src, '<realm-card>', 'exec'), {'__probe_root__': str(sub)})
            trap_icon.assert_not_called()
            saved_rc = _strict_loads((export_dir / 'result-v4.json').read_text('utf-8'))
        self.assertEqual(saved_rc['icons'][0]['source'], 'icon/item/taigu.png')


if __name__ == '__main__':
    unittest.main()
