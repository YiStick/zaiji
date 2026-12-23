# 在迁移后的任意中文目录运行实际独立探针脚本；所有游戏模块、图片接口和文件写入均使用替身。
import os
import pathlib
import sys
import types
import unittest
from unittest.mock import mock_open, patch

# REPOSITORY 从本测试定位单仓库，不依赖运行目录或原开发机盘符。
REPOSITORY = pathlib.Path(__file__).resolve().parents[3]


# self 为离线测试实例，只执行原脚本的公共配置和输出逻辑，不连接真实游戏。
class IndependentProbeTests(unittest.TestCase):
    # 缺失公共配置保留空值，输出必须进入注入的迁移目录，并且不需要玩家对象。
    def test_resource_probe_writes_only_to_injected_directory(self):
        # root、script 是带中文的任意迁移目录及本仓库实际源码。
        root = pathlib.Path('D:/中文 迁移/probes/resource-probe')
        script = (REPOSITORY / 'probes/resource-probe/src/probe.py').read_text(encoding='utf-8')
        # namespace 注入 Rust 约定目录；modules 没有 Globals 或 player1。
        namespace = {'__probe_root__': str(root)}
        modules = {
            'com.data.cdata.hunling_base': types.SimpleNamespace(data={100: {'name': '公共契灵'}}),
            'com.data.cdata.hunling_mark': types.SimpleNamespace(data={}),
        }
        output = mock_open()
        with patch.dict(sys.modules, modules), patch('builtins.open', output):
            exec(compile(script, '<resource-probe>', 'exec'), namespace)
        self.assertEqual(
            namespace['out']['com.data.cdata.hunling_base']['rows']['100'],
            {'name': repr('公共契灵')},
        )
        self.assertIsNone(namespace['out']['com.data.cdata.hunling_base']['rows']['101'])
        self.assertEqual(
            output.call_args.args[0], str(root / ('hunling-config-%d.json' % os.getpid()))
        )

    # 渲染输出必须使用迁移目录，原角色编号和明确失败原因继续保留。
    def test_render_probe_keeps_source_and_relocated_output(self):
        # saved 保存图像接口收到的目标，root 是不实际创建的含中文目录。
        saved = []
        root = pathlib.Path('D:/中文 迁移/probes/hunling-render-probe')

        # 模拟图像仅接受原版公共资源路径，初始化失败时不应尝试导出。
        class FakeImage:
            # self 为图像替身，source 为待解码路径；仅第一张公共图像成功。
            def initWithImageFile(self, source):
                return source.endswith('pic_zhujue01.png')

            # self 为成功解码的替身，返回原图宽度。
            def getWidth(self):
                return 16

            # self 为成功解码的替身，返回原图高度。
            def getHeight(self):
                return 32

            # target、premultiplied 保持原导出接口的目标与标志，返回实际保存成功替身。
            def saveToFile(self, target, premultiplied):
                saved.append((target, premultiplied))
                return True

        # script、namespace 和 output 分别为原脚本、注入目录与隔离文件输出。
        script = (REPOSITORY / 'probes/hunling-render-probe/src/probe.py').read_text(
            encoding='utf-8'
        )
        namespace = {'__probe_root__': str(root)}
        output = mock_open()
        with patch.dict(
            sys.modules,
            {'cc': types.SimpleNamespace(Image=types.SimpleNamespace(create=FakeImage))},
        ):
            with patch('builtins.open', output):
                exec(compile(script, '<render-probe>', 'exec'), namespace)
        self.assertEqual(saved, [(str(root / 'role-10.png'), False)])
        self.assertEqual(namespace['out'][10]['size'], [16, 32])
        self.assertEqual(
            namespace['out'][11], {'source': 'ui/yaoguaibody/pic_zhujue02.png', 'loaded': False}
        )
        self.assertEqual(
            output.call_args.args[0], str(root / ('role-export-%d.json' % os.getpid()))
        )


if __name__ == '__main__':
    unittest.main()
