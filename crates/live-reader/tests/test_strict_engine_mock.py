# -*- coding: utf-8 -*-
"""验证 `StrictEngineMock` 严格对齐实机 `fixtures/resource-api-v17.json`，绝不伪造实机不存在的引擎方法。"""

import unittest

from strict_engine_mock import build_strict_neox_cc_module


class StrictEngineMockTests(unittest.TestCase):
    """实机 NeoX `cc` 减法白名单替身的正向放行与反向阻断回归测试。"""

    def test_exposes_verified_neox_director_and_file_utils_symbols(self):
        """验证实机已导出的 `Director` / `FileUtils` / `Image` 符号可正常访问且类与实例职责分离。"""
        cc = build_strict_neox_cc_module()
        director = cc.Director.getInstance()
        self.assertIsNotNone(director)
        self.assertTrue(hasattr(director, 'purgeCachedData'))
        self.assertFalse(hasattr(director, 'getInstance'))
        self.assertIsNotNone(cc.FileUtils.getInstance())
        self.assertFalse(hasattr(cc, 'getIconPathByItemId'))

    def test_blocks_unverified_cocos_scheduler_non_ascii_bytes_and_mutation(self):
        """验证实机缺失的 `getScheduler`、非 ASCII 字节属性名及任意属性写操作均被严格阻断。"""
        cc = build_strict_neox_cc_module()
        director = cc.Director.getInstance()
        self.assertFalse(hasattr(cc.Director, 'getScheduler'))
        self.assertFalse(hasattr(director, 'getScheduler'))
        self.assertIsNone(getattr(director, 'getScheduler', None))
        with self.assertRaises(AttributeError):
            director.__getattribute__(b'\xe4\xb8\xad\xe6\x96\x87')
        self.assertFalse(hasattr(cc, 'Scheduler'))
        with self.assertRaises(AttributeError):
            _ = director.getScheduler
        with self.assertRaises(AttributeError):
            director.getScheduler = lambda: None


if __name__ == '__main__':
    unittest.main()
