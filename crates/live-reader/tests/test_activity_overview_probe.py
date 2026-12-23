# 活动公共配置探针的离线边界：只读取白名单映射，拒绝展开未知实例，结果进入显式目录。
import json
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# PROBE_DIR 定位实际嵌入脚本，避免用复制的实现验证自身。
PROBE_DIR = pathlib.Path(__file__).resolve().parents[1] / 'activity-overview-probe' / 'src'


class BindictProxy:
    """只提供公共配置 items 的受控替身，不模拟任何账号或游戏方法。"""

    def __init__(self, rows):
        """self 为映射替身，rows 为测试用公共配置。"""
        # rows 仅保留调用方传入的虚构公共数据。
        self.rows = rows

    def items(self):
        """self 为公开映射替身；返回原始键值项。"""
        return self.rows.items()


class ActivityOverviewProbeTests(unittest.TestCase):
    """执行本仓库实际 Python 分片，不启动游戏或访问网络。"""

    def setUp(self):
        """self 为测试上下文；加载真实公共配置序列化函数。"""
        # namespace 是本例独立脚本命名空间。
        self.namespace = {}
        exec(
            compile((PROBE_DIR / 'public_rows.py').read_text('utf-8'), '<public_rows>', 'exec'),
            self.namespace,
        )

    def test_accepts_verified_proxy_and_keeps_unknown_values_opaque(self):
        """self 为离线测试；保留公开时间字段，未知实例只记录类型。"""
        # snapshot、rows 分别是实际函数与虚构公共配置，不包含真实账号。
        snapshot = self.namespace['_zaiji_activity_public_rows']
        rows = BindictProxy({7: {'StartTime': '2026|11|4|8|0', 'unknown': object()}})
        self.assertEqual(snapshot(rows)['rows']['7']['StartTime'], '2026|11|4|8|0')
        self.assertEqual(snapshot(rows)['rows']['7']['unknown'], {'__type__': 'object'})
        self.assertIsNone(snapshot(object())['rows'])

    def test_marks_truncated_configuration_instead_of_claiming_completeness(self):
        """self 为离线测试；超过行预算时明确标记原始总数与不完整状态。"""
        # result 来自实际受限快照函数，五千零一条均为虚构公共行。
        result = self.namespace['_zaiji_activity_public_rows'](
            BindictProxy(dict.fromkeys(range(5001)))
        )
        self.assertEqual(result['count'], 5001)
        self.assertTrue(result['truncated'])
        self.assertEqual(len(result['rows']), 5000)

    def test_writes_public_overview_without_requiring_player_object(self):
        """self 为离线测试；完整脚本无需 Globals 或 ClientAvatar，按注入目录输出。"""
        # module、activity 是测试用公开配置模块及空活动逻辑模块。
        module = types.ModuleType('com.data.cdata.Activity_UI')
        module.data = BindictProxy(
            {9: {'ActivityNameForCalendar': '虚构活动', 'EndTime': '2026|11|10|23|59'}}
        )
        activity = types.ModuleType('com.ActivityData')
        with tempfile.TemporaryDirectory(prefix='zaiji-activity-') as directory:
            self.namespace['__reader_root__'] = directory
            with patch.dict(sys.modules, {module.__name__: module, activity.__name__: activity}):
                exec(
                    compile(
                        (PROBE_DIR / 'probe.py').read_text('utf-8'), '<activity_probe>', 'exec'
                    ),
                    self.namespace,
                )
            # files、result 是本次测试目录内的真实写入与解析结果。
            files = list(pathlib.Path(directory).glob('activity-overview-*.json'))
            self.assertEqual(len(files), 1)
            result = json.loads(files[0].read_text('utf-8'))
            self.assertTrue(result['ok'])
            self.assertEqual(
                result['config_shapes'][module.__name__]['rows']['9']['EndTime'], '2026|11|10|23|59'
            )
            self.assertNotIn('player', result)


if __name__ == '__main__':
    unittest.main()
