# 验证原位置记录按角色隔离保存在游戏进程内、回读校验防 None 假成功及异线程 Cocos 调度保护。
import sys
import threading
import types
import unittest

sys.path.insert(0, __import__('pathlib').Path(__file__).parent.as_posix())
from location_support import SCRIPT, clear_store, game, run  # noqa: E402


class LocationOriginalTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(clear_store)

    def test_original_is_kept_in_the_game_process_and_survives_client_restart(self):
        win, lbs, modules = game(lbs=(121.0, 30.0), self_pos=(29.5, 106.5))
        first = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertTrue(first['restorable'])
        second = run({'action': 'apply', 'lat': 31.2, 'lng': 121.5}, modules)
        self.assertEqual(second['original']['win32_pos']['values'], [121.4, 31.2])
        self.assertEqual(second['original']['jj_self_pos']['values'], [29.5, 106.5])
        bad = {'win32_pos': {'kind': 'tuple', 'values': [1.0, 2.0]}}
        restored = run({'action': 'restore', 'original': bad}, modules)
        self.assertEqual(restored['status'], 'ok')
        self.assertFalse(restored['restorable'])
        self.assertEqual(win.win32_pos, (121.4, 31.2))
        self.assertEqual(lbs.login_lbs_king_location, (121.0, 30.0))
        self.assertEqual(modules['com.JiejieData'].jj_self_pos, (29.5, 106.5))

    def test_restore_without_any_record_is_reported_not_guessed(self):
        win, _lbs, modules = game()
        self.assertFalse(run({'action': 'probe'}, modules)['restorable'])
        result = run({'action': 'restore'}, modules)
        self.assertEqual(result['status'], 'no-record')
        self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_failed_apply_leaves_no_original_record(self):
        _win, _lbs, modules = game(lbs=(1.0, 2.0), frozen=('login_lbs_king_location',))
        self.assertEqual(
            run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)['status'], 'verify-failed'
        )
        self.assertFalse(run({'action': 'probe'}, modules)['restorable'])

    def test_multi_character_isolation_and_fifo_capacity(self):
        """同进程切换角色 A/B 时各自独立判定 restorable 与还原原值，超 16 角色按序淘汰最早项。"""
        win, _lbs, modules = game(win=(120.1, 30.2), lbs=(120.1, 30.2), player=(7, 1))
        self.assertEqual(
            run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)['status'], 'ok'
        )
        # 切到角色 B (8, 1)：不得复用角色 A 的原坐标。
        modules['Globals'].player1.id = 8
        self.assertFalse(run({'action': 'probe'}, modules)['restorable'])
        self.assertEqual(run({'action': 'restore'}, modules)['status'], 'no-record')
        # 切回角色 A (7, 1)：仍能还原 A 的首次真实定位。
        modules['Globals'].player1.id = 7
        self.assertTrue(run({'action': 'probe'}, modules)['restorable'])
        self.assertEqual(run({'action': 'restore'}, modules)['status'], 'ok')
        self.assertEqual(win.win32_pos, (120.1, 30.2))

        # 依次为 17 个角色记录原值，最早的 (100, 1) 被确定性淘汰，(101, 1) 仍保留。
        for rid in range(100, 117):
            modules['Globals'].player1.id = rid
            win.win32_pos = (100.0 + (rid - 100) * 0.1, 30.0)
            self.assertEqual(
                run({'action': 'apply', 'lat': 35.0, 'lng': 115.0}, modules)['status'], 'ok'
            )
        modules['Globals'].player1.id = 100
        self.assertFalse(run({'action': 'probe'}, modules)['restorable'])
        modules['Globals'].player1.id = 101
        self.assertTrue(run({'action': 'probe'}, modules)['restorable'])

    def test_restore_none_readback_error_fails_and_rolls_back(self):
        """原值为 None 时，若写入 None 后属性读取变为非法格式进入 after_errors，必须报错并回滚。"""

        class CorruptOnNone(types.SimpleNamespace):
            def __setattr__(self, name, value):
                if name == 'login_lbs_king_location' and value is None:
                    super().__setattr__(name, 'corrupted-string')
                else:
                    super().__setattr__(name, value)

        win, _lbs, modules = game(lbs=None)
        corrupt_lbs = CorruptOnNone(login_lbs_king_location=None)
        modules['module.lbs_king.LbsKingLogic'] = corrupt_lbs
        self.assertEqual(
            run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)['status'], 'ok'
        )
        restored = run({'action': 'restore'}, modules)
        self.assertEqual(restored['status'], 'verify-failed')
        self.assertIn('login_lbs_king_location', restored['failed'])
        self.assertEqual(win.win32_pos, (116.4, 39.9))

    def test_worker_thread_dispatches_via_cocos_scheduler_and_cancels_late_timeout(self):
        """异线程执行修改时经 Cocos 主线程调度；超时返回 busy 且迟到回调绝不再篡改游戏状态。"""
        win, _lbs, modules = game()
        dispatched = []
        modules['cc'] = types.SimpleNamespace(
            Director=types.SimpleNamespace(
                getInstance=lambda: types.SimpleNamespace(
                    getScheduler=lambda: types.SimpleNamespace(
                        performFunctionInCocosThread=lambda fn: dispatched.append(fn)
                    )
                )
            )
        )
        # 正常派发：后台线程投递后立即执行回调，返回 ok。
        box = []

        def run_ok():
            def immediate(fn):
                dispatched.append('called')
                fn()

            modules['cc'].Director.getInstance = lambda: types.SimpleNamespace(
                getScheduler=lambda: types.SimpleNamespace(performFunctionInCocosThread=immediate)
            )
            box.append(run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules))

        worker = threading.Thread(target=run_ok)
        worker.start()
        worker.join()
        self.assertEqual(dispatched, ['called'])
        self.assertEqual(box[0]['status'], 'ok')

        # 超时保护：直接测试 run_on_main_thread_if_available 在异线程超时取消后迟到回调不执行。
        ns = {}
        exec(compile(SCRIPT.split('def location_main():')[0], '<loc-lib>', 'exec'), ns)
        late_fns = []
        ns['sys'].modules['cc'] = types.SimpleNamespace(
            Director=types.SimpleNamespace(
                getInstance=lambda: types.SimpleNamespace(
                    getScheduler=lambda: types.SimpleNamespace(
                        performFunctionInCocosThread=lambda fn: late_fns.append(fn)
                    )
                )
            )
        )
        mutated = []
        res_holder = []

        def timeout_worker():
            res_holder.append(
                ns['run_on_main_thread_if_available'](lambda: mutated.append(1), timeout_sec=0.02)
            )

        t2 = threading.Thread(target=timeout_worker)
        t2.start()
        t2.join()
        self.assertEqual(res_holder[0], (False, None))
        # 模拟远程线程桥接器已执行 PyDict_Clear(globals) 清空全部全局与 __builtins__ 后迟到唤醒，绝不抛 NameError。
        ns.clear()
        late_fns[0]()
        self.assertEqual(mutated, [])

    def test_inflight_callback_defers_globals_clear_until_main_thread_finishes(self):
        """主线程已启动但执行超时：标记 __zaiji_async_inflight__，待脚本退出且主线程完成后自清空 globals。"""
        ns = {}
        exec(compile(SCRIPT.split('def location_main():')[0], '<loc-inflight>', 'exec'), ns)
        scheduled = []
        entered = threading.Event()
        unblock = threading.Event()
        ns['sys'].modules['cc'] = types.SimpleNamespace(
            Director=types.SimpleNamespace(
                getInstance=lambda: types.SimpleNamespace(
                    getScheduler=lambda: types.SimpleNamespace(
                        performFunctionInCocosThread=lambda fn: scheduled.append(fn)
                    )
                )
            )
        )
        ns['HELPER_CANARY'] = 42
        observed = []
        out = []

        def slow_task():
            entered.set()
            unblock.wait(2.0)
            observed.append(ns['HELPER_CANARY'])
            return 'ok'

        def remote_worker():
            out.append(
                ns['run_on_main_thread_if_available'](
                    slow_task, timeout_sec=0.01, inflight_timeout_sec=0.02
                )
            )

        rt = threading.Thread(target=remote_worker)
        rt.start()
        while not scheduled:
            threading.Event().wait(0.002)
        mt = threading.Thread(target=scheduled[0])
        mt.start()
        self.assertTrue(entered.wait(1.0))
        rt.join()
        self.assertEqual(out[0], (False, None))
        self.assertTrue(ns.get('__zaiji_async_inflight__'))
        # 模拟 bridge-runtime.rs 检测到在途标志后写入 __zaiji_script_done__ 并跳过远程 dict_clear。
        ns['__zaiji_script_done__'] = True
        unblock.set()
        mt.join()
        self.assertEqual(observed, [42])
        self.assertEqual(len(ns), 0)


if __name__ == '__main__':
    unittest.main()
