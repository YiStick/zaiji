# 验证原位置记录保存在游戏进程内：客户端重启后仍能还原真实定位，没有记录时明确报告。
import sys
import unittest

sys.path.insert(0, __import__('pathlib').Path(__file__).parent.as_posix())
from location_support import clear_store, game, run  # noqa: E402


class LocationOriginalTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(clear_store)

    def test_original_is_kept_in_the_game_process_and_survives_client_restart(self):
        win, lbs, modules = game(lbs=(121.0, 30.0), self_pos=(29.5, 106.5))
        first = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertTrue(first['restorable'])
        # 客户端重启后没有任何记录，再次应用其他位置：原值仍是第一次应用前的真实定位。
        second = run({'action': 'apply', 'lat': 31.2, 'lng': 121.5}, modules)
        self.assertEqual(second['original']['win32_pos']['values'], [121.4, 31.2])
        self.assertEqual(second['original']['jj_self_pos']['values'], [29.5, 106.5])
        # 请求里没有原值、甚至带了错误原值，还原也使用进程内保存的真实定位。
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


if __name__ == '__main__':
    unittest.main()
