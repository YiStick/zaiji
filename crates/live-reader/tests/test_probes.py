# 验证整理后的维护探针保持真实输出与逐项错误隔离，所有游戏模块和文件写入均使用替身。
import pathlib
import sys
import types
import unittest
from unittest.mock import mock_open, patch

# ROOT 指向实际探针源码，不维护另一份模拟实现。
ROOT = pathlib.Path(__file__).resolve().parents[1]


# image 模拟真实图像接口；不连接游戏引擎或写入客户端素材。
class FakeImage:
    # self 为本次模拟图像；path 为原版素材路径。返回实际加载状态替身。
    def initWithImageFile(self, path):
        return path.endswith('/existing.png')

    # self 为模拟图像；path 为保留的目标路径。验证只保存已成功加载的图像。
    def saveToFile(self, path):
        return pathlib.Path(path).name == '1.png'


# self 为独立测试实例，探针执行不接触实际游戏模块或文件。
class ProbeTests(unittest.TestCase):
    # 验证缺失图标跳过、加载失败保留、已提取素材名称和来源不变。
    def test_honor_probe_preserves_source_and_missing_image(self):
        # data 使用已有配置结构；modules 为脚本实际导入的模块替身。
        data = {
            1: {'icon': 'existing', 'name': '已核对'},
            2: {'icon': 'missing', 'name': '缺图'},
            3: {},
        }
        modules = {
            'cc': types.SimpleNamespace(Image=types.SimpleNamespace(create=FakeImage)),
            'com.data.cdata': types.SimpleNamespace(clubid=types.SimpleNamespace(data=data)),
        }
        # namespace 接收原脚本结果；output 隔离所有探针路径。
        namespace = {'__probe_root__': str(ROOT / 'honor-probe')}
        output = mock_open()
        script = (ROOT / 'honor-probe/src/probe.py').read_text(encoding='utf-8')
        with patch.dict(sys.modules, modules), patch('builtins.open', output):
            exec(compile(script, '<honor-probe>', 'exec'), namespace)
        self.assertEqual(
            namespace['out'],
            [
                {'id': 1, 'name': '已核对', 'source': 'icon/yingyuan/existing.png', 'saved': True},
                {'id': 2, 'name': '缺图', 'source': 'icon/yingyuan/missing.png', 'saved': False},
            ],
        )
        self.assertEqual(output.call_args.args[0], str(ROOT / 'support-images-v30.json'))

    # 验证技能字段筛选、长度约束和单条异常不影响其余技能。
    def test_skill_probe_preserves_fields_and_failure_isolation(self):
        # lookup 与游戏接口同签名；编号 2732 故意失败，其余提供实际字段形状。
        def lookup(skill_id, level, awake):
            self.assertEqual((level, awake), (1, False))
            if skill_id == 2732:
                raise ValueError('缺失技能')
            return {'icon': '真实路径', 'desc': '字' * 350, 'unrelated': 7}

        # namespace 接收原脚本输出；模块与文件访问均在当前测试中替换。
        namespace = {'__probe_root__': str(ROOT / 'inspect-collection')}
        script = (ROOT / 'inspect-collection/src/probe.py').read_text(encoding='utf-8')
        with patch.dict(
            sys.modules, {'com.data.cdata.skill': types.SimpleNamespace(getSkillData=lookup)}
        ):
            with patch('builtins.open', mock_open()):
                exec(compile(script, '<skill-probe>', 'exec'), namespace)
        self.assertEqual(namespace['out']['2732'], {'error': '缺失技能'})
        self.assertEqual(namespace['out']['6111'], {'icon': '真实路径', 'desc': '字' * 300})


if __name__ == '__main__':
    unittest.main()
