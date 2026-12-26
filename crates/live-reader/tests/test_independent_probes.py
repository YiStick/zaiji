# 在迁移后的中文目录运行实际独立探针脚本；校验静态元数据只读登记（禁调 cc.Image）与原子写盘。
import json
import os
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

# REPOSITORY 从本测试定位单仓库，不依赖运行目录或原开发机盘符。
REPOSITORY = pathlib.Path(__file__).resolve().parents[3]


# self 为离线测试实例，只执行原脚本的公共配置和输出逻辑，不连接真实游戏。
class IndependentProbeTests(unittest.TestCase):
    # 缺失公共配置保留空值，缓存为 None 的模块安全报错，输出原子写入注入的中文目录。
    def test_resource_probe_writes_only_to_injected_directory(self):
        script = (REPOSITORY / 'probes/resource-probe/src/probe.py').read_text(encoding='utf-8')
        modules = {
            'com.data.cdata.hunling_base': types.SimpleNamespace(data={100: {'name': '公共契灵'}}),
            'com.data.cdata.hunling_mark': None,
        }
        with tempfile.TemporaryDirectory(prefix='中文 迁移-') as tmp_dir:
            namespace = {'__probe_root__': tmp_dir}
            with patch.dict(sys.modules, modules):
                exec(compile(script, '<resource-probe>', 'exec'), namespace)
            target = pathlib.Path(tmp_dir) / ('hunling-config-%d.json' % os.getpid())
            saved = json.loads(target.read_text(encoding='utf-8'))
            self.assertEqual(list(pathlib.Path(tmp_dir).glob('*.tmp')), [])
        self.assertEqual(
            saved['com.data.cdata.hunling_base']['rows']['100'],
            {'name': repr('公共契灵')},
        )
        self.assertIsNone(saved['com.data.cdata.hunling_base']['rows']['101'])
        self.assertIn('error', saved['com.data.cdata.hunling_mark'])

    # 主角图像探针不得在远程线程调用 cc.Image.create，仅登记静态包内路径并原子写出。
    def test_render_probe_keeps_source_without_calling_cc_image(self):
        forbidden_create = Mock(side_effect=AssertionError('远程线程严禁调用 cc.Image.create'))
        script = (REPOSITORY / 'probes/hunling-render-probe/src/probe.py').read_text(
            encoding='utf-8'
        )
        with tempfile.TemporaryDirectory(prefix='中文 迁移-') as tmp_dir:
            namespace = {'__probe_root__': tmp_dir}
            with patch.dict(
                sys.modules,
                {'cc': types.SimpleNamespace(Image=types.SimpleNamespace(create=forbidden_create))},
            ):
                exec(compile(script, '<render-probe>', 'exec'), namespace)
            forbidden_create.assert_not_called()
            target = pathlib.Path(tmp_dir) / ('role-export-%d.json' % os.getpid())
            saved = json.loads(target.read_text(encoding='utf-8'))
        self.assertEqual(
            saved['10'],
            {
                'source': 'ui/yaoguaibody/pic_zhujue01.png',
                'saved': False,
                'mode': 'metadata-only',
            },
        )
        self.assertEqual(
            saved['11'],
            {
                'source': 'ui/yaoguaibody/pic_zhujue02.png',
                'saved': False,
                'mode': 'metadata-only',
            },
        )


if __name__ == '__main__':
    unittest.main()
