# 验证虚拟定位脚本：忙碌拒绝、格式拒绝、回读校验回滚、角色切换与还原，全部使用内存替身。
import sys
import types
import unittest

sys.path.insert(0, __import__('pathlib').Path(__file__).parent.as_posix())
from location_support import ClientAvatar, clear_store, game, run  # noqa: E402


class LocationTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(clear_store)

    def test_probe_is_read_only_and_reports_identity(self):
        win, _lbs, modules = game()
        result = run({'action': 'probe', 'request': 'a'}, modules)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['request'], 'a')
        self.assertEqual(result['identity'], [7, 1])
        self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_apply_keeps_type_and_detects_order_from_current_value(self):
        win, lbs, modules = game(lbs=[121.0, 30.0], self_pos=(31.2, 121.4))
        result = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(win.win32_pos, (116.4, 39.9))
        self.assertEqual(lbs.login_lbs_king_location, [116.4, 39.9])
        self.assertEqual(modules['com.JiejieData'].jj_self_pos, (39.9, 116.4))
        self.assertEqual(result['original']['win32_pos']['values'], [121.4, 31.2])
        self.assertEqual(result['original']['jj_self_pos']['values'], [31.2, 121.4])

    def test_empty_values_use_requested_order(self):
        win, _lbs, modules = game(win=None)
        run({'action': 'apply', 'lat': 39.9, 'lng': 116.4, 'order': 'lat_lng'}, modules)
        self.assertEqual(win.win32_pos, (39.9, 116.4))

    def test_busy_when_game_is_fetching_location(self):
        for timer, callback in ((5, None), (0, lambda: None)):
            win, _lbs, modules = game(timer=timer, callback=callback)
            result = run({'action': 'apply', 'lat': 1, 'lng': 2}, modules)
            self.assertEqual(result['status'], 'busy')
            self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_unsupported_format_and_missing_attributes_never_write(self):
        win, _lbs, modules = game(win='31.2,121.4')
        self.assertEqual(
            run({'action': 'apply', 'lat': 1, 'lng': 2}, modules)['status'], 'unsupported-format'
        )
        self.assertEqual(win.win32_pos, '31.2,121.4')
        del modules['module.lbs_king.LbsKingLogic']
        self.assertEqual(run({'action': 'probe'}, modules)['status'], 'unsupported')

    def test_identity_requires_client_avatar_and_positive_non_bool_ids(self):
        win, _lbs, modules = game()
        modules['Globals'].player1 = ClientAvatar(id=lambda: 1, short_id=9, server_id=2)
        self.assertEqual(run({'action': 'probe'}, modules)['identity'], [9, 2])
        # 非 ClientAvatar 过渡对象、零值、负数、布尔或方法对象均必须拒绝并返回 not-ready。
        for invalid_player in (
            types.SimpleNamespace(short_id=9, server_id=2),
            ClientAvatar(id=lambda: 1, server_id=2),
            ClientAvatar(short_id=0, id=0, server_id=1),
            ClientAvatar(short_id=9, server_id=0),
            ClientAvatar(short_id=-5, server_id=2),
            ClientAvatar(short_id=True, server_id=2),
        ):
            modules['Globals'].player1 = invalid_player
            self.assertEqual(run({'action': 'probe'}, modules)['status'], 'not-ready')
        self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_unexpected_values_still_produce_a_result_file(self):
        win, _lbs, modules = game()
        modules['module.jiejie.MapManager'].getRealLocation_timer = object()
        result = run({'action': 'probe', 'request': 'r'}, modules)
        self.assertEqual(result['request'], 'r')
        self.assertIn(result['status'], ('ok', 'error'))

    def test_error_result_still_carries_the_request_id_and_reason(self):
        class Boom(object):
            def __eq__(self, other):
                raise RuntimeError('compare failed')

        _win, _lbs, modules = game(timer=Boom())
        result = run({'action': 'apply', 'lat': 1, 'lng': 2, 'request': 'r42'}, modules)
        self.assertEqual(result['request'], 'r42')
        self.assertEqual(result['status'], 'error')
        self.assertIn('compare failed', result['error'])

    def test_character_change_requires_restart(self):

        win, _lbs, modules = game(player=(8, 1))
        result = run({'action': 'apply', 'lat': 1, 'lng': 2, 'identity': [7, 1]}, modules)
        self.assertEqual(result['status'], 'character-changed')
        self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_failed_readback_rolls_back_the_whole_group(self):
        win, lbs, modules = game(lbs=(121.0, 30.0), frozen=('login_lbs_king_location',))
        result = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertEqual(result['status'], 'verify-failed')
        self.assertEqual(win.win32_pos, (121.4, 31.2))
        self.assertEqual(lbs.login_lbs_king_location, (121.0, 30.0))

    def test_invalid_coordinates_are_rejected(self):
        win, _lbs, modules = game()
        for lat, lng in ((91, 0), (0, 181), (float('nan'), 0), ('1', 2), (True, 2)):
            self.assertEqual(
                run({'action': 'apply', 'lat': lat, 'lng': lng}, modules)['status'], 'bad-request'
            )
        self.assertEqual(win.win32_pos, (121.4, 31.2))

    def test_restore_writes_original_values_and_types(self):
        win, lbs, modules = game(lbs=[121.0, 30.0], self_pos=(29.5, 106.5))
        applied = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        restored = run({'action': 'restore', 'original': applied['original']}, modules)
        self.assertEqual(restored['status'], 'ok')
        self.assertEqual(win.win32_pos, (121.4, 31.2))
        self.assertEqual(lbs.login_lbs_king_location, [121.0, 30.0])
        self.assertEqual(modules['com.JiejieData'].jj_self_pos, (29.5, 106.5))

    def test_status_reports_whether_game_overwrote_location(self):
        win, _lbs, modules = game(lbs=(121.0, 30.0))
        run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertTrue(run({'action': 'status', 'lat': 39.9, 'lng': 116.4}, modules)['matches'])
        win.win32_pos = (121.4, 31.2)
        self.assertFalse(run({'action': 'status', 'lat': 39.9, 'lng': 116.4}, modules)['matches'])

    def test_status_honors_explicit_lng_lat_order_when_longitude_le_90(self):
        # 新疆/西藏等经度 <= 90 区域使用显式 lng_lat 顺序写入时，status 核对必须复用同一顺序。
        _win, _lbs, modules = game(win=None, lbs=None, self_pos=None)
        applied = run(
            {'action': 'apply', 'lat': 43.8, 'lng': 87.6, 'order': 'lng_lat'},
            modules,
        )
        self.assertEqual(applied['status'], 'ok')
        checked = run(
            {'action': 'status', 'lat': 43.8, 'lng': 87.6, 'order': 'lng_lat'},
            modules,
        )
        self.assertTrue(checked['matches'])

    def test_apply_and_restore_sync_server_in_lat_lng_order_while_probe_never_syncs(self):
        _win, _lbs, modules = game(win=(29.55, 106.54), self_pos=None)
        run({'action': 'probe'}, modules)
        self.assertEqual(modules['Globals']._test_synced, [])
        applied = run({'action': 'apply', 'lat': 31.3017, 'lng': 121.5149}, modules)
        self.assertTrue(applied['synced'])
        self.assertEqual(modules['Globals']._test_synced[-1], [31.3017, 121.5149])
        # 原 jj_self_pos 为 None 时，还原后回退到 win32_pos 的原坐标通知服务端。
        restored = run({'action': 'restore'}, modules)
        self.assertTrue(restored['synced'])
        self.assertEqual(modules['Globals']._test_synced[-1], [29.55, 106.54])

    def test_sync_failure_keeps_local_write_and_reports_sync_error(self):
        win, _lbs, modules = game()
        modules['Globals'].player1.sync_self_pos = lambda _pos: (_ for _ in ()).throw(
            RuntimeError('rpc offline')
        )
        result = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertEqual(result['status'], 'ok')
        self.assertFalse(result['synced'])
        self.assertIn('rpc offline', result['sync_error'])
        self.assertEqual(win.win32_pos, (116.4, 39.9))

    def test_restore_allows_in_process_sentinel_but_rejects_invalid_external_fallback(self):
        win, _lbs, modules = game(win=(999.0, 999.0), lbs=(121.0, 30.0))
        applied = run({'action': 'apply', 'lat': 39.9, 'lng': 116.4}, modules)
        self.assertEqual(applied['status'], 'ok')
        # 进程内原始快照可无条件还原，即使原值为哨兵坐标。
        restored = run({'action': 'restore'}, modules)
        self.assertEqual(restored['status'], 'ok')
        self.assertEqual(win.win32_pos, (999.0, 999.0))
        # 清空进程内快照后，外部传入越界回退记录必须被拒。
        bad = run(
            {
                'action': 'restore',
                'original': {
                    'win32_pos': {'kind': 'tuple', 'values': [999.0, 999.0]},
                    'login_lbs_king_location': {'kind': 'tuple', 'values': [121.0, 30.0]},
                    'jj_self_pos': None,
                },
            },
            modules,
        )
        self.assertEqual(bad['status'], 'bad-request')


if __name__ == '__main__':
    unittest.main()
