# 验证整理后的维护探针仅提取静态元数据（绝不异线程调用 cc.Image）并保持逐项错误隔离与原子写盘。
import json
import pathlib
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

# ROOT 指向实际探针源码，不维护另一份模拟实现。
ROOT = pathlib.Path(__file__).resolve().parents[1]


# self 为独立测试实例，探针执行不接触实际游戏模块或引擎渲染器。
class ProbeTests(unittest.TestCase):
    # 验证应援探针不调用 cc.Image.create，仅登记静态资源路径并原子写出 JSON。
    def test_honor_probe_preserves_source_without_calling_cc_image(self):
        data = {
            1: {'icon': 'existing', 'name': '已核对'},
            2: {'icon': 'missing', 'name': '缺图'},
            3: {},
        }
        forbidden_create = Mock(side_effect=AssertionError('远程线程严禁调用 cc.Image.create'))
        modules = {
            'cc': types.SimpleNamespace(Image=types.SimpleNamespace(create=forbidden_create)),
            'com.data.cdata': types.SimpleNamespace(clubid=types.SimpleNamespace(data=data)),
        }
        script = (ROOT / 'honor-probe/src/probe.py').read_text(encoding='utf-8')
        with tempfile.TemporaryDirectory(prefix='zaiji-honor-') as tmp_dir:
            probe_dir = pathlib.Path(tmp_dir) / 'honor-probe'
            probe_dir.mkdir()
            namespace = {'__probe_root__': str(probe_dir)}
            with patch.dict(sys.modules, modules):
                exec(compile(script, '<honor-probe>', 'exec'), namespace)
            forbidden_create.assert_not_called()
            saved = json.loads(
                (pathlib.Path(tmp_dir) / 'support-images-v30.json').read_text('utf-8')
            )
        self.assertEqual(
            saved,
            [
                {
                    'id': 1,
                    'name': '已核对',
                    'source': 'icon/yingyuan/existing.png',
                    'saved': False,
                    'mode': 'metadata-only',
                },
                {
                    'id': 2,
                    'name': '缺图',
                    'source': 'icon/yingyuan/missing.png',
                    'saved': False,
                    'mode': 'metadata-only',
                },
            ],
        )

    # 验证技能探针仅只读访问静态 data 字典（严禁调用 getSkillData），且保持字段筛选、长度约束与单条异常隔离。
    def test_skill_probe_preserves_fields_and_failure_isolation(self):
        class SkillDataTable(dict):
            def get(self, key, default=None):
                if key in (2732, (2732, 1)):
                    raise ValueError('缺失技能')
                if isinstance(key, int):
                    return {'icon': '真实路径', 'desc': '字' * 350, 'unrelated': 7}
                return default

        forbidden_call = Mock(side_effect=AssertionError('远程线程严禁调用 skills.getSkillData'))
        script = (ROOT / 'inspect-collection/src/probe.py').read_text(encoding='utf-8')
        with tempfile.TemporaryDirectory(prefix='zaiji-skill-') as tmp_dir:
            probe_dir = pathlib.Path(tmp_dir) / 'inspect-collection'
            probe_dir.mkdir()
            namespace = {'__probe_root__': str(probe_dir)}
            with patch.dict(
                sys.modules,
                {
                    'com.data.cdata.skill': types.SimpleNamespace(
                        data=SkillDataTable(), getSkillData=forbidden_call
                    )
                },
            ):
                exec(compile(script, '<skill-probe>', 'exec'), namespace)
            forbidden_call.assert_not_called()
            saved = json.loads((pathlib.Path(tmp_dir) / 'skill-icon-probe.json').read_text('utf-8'))
        self.assertEqual(saved['2732'], {'error': '缺失技能'})
        self.assertEqual(saved['6111'], {'icon': '真实路径', 'desc': '字' * 300})

    # 验证应援探针异常分支兼容 GBK 字节串异常栈（不因 .encode('utf-8') 二次崩溃）且写盘失败自动清理 .tmp。
    def test_honor_probe_gbk_traceback_and_tmp_cleanup_on_replace_failure(self):
        script = (ROOT / 'honor-probe/src/probe.py').read_text(encoding='utf-8')
        with tempfile.TemporaryDirectory(prefix='zaiji-honor-err-') as tmp_dir:
            probe_dir = pathlib.Path(tmp_dir) / 'honor-probe'
            probe_dir.mkdir()
            with patch.dict(sys.modules, {'com.data.cdata': None, 'com.data.cdata.clubid': None}):
                with patch(
                    'traceback.format_exc',
                    return_value='模拟中文GBK异常栈'.encode('gbk'),
                ):
                    exec(compile(script, '<honor-err>', 'exec'), {'__probe_root__': str(probe_dir)})
            err_file = pathlib.Path(tmp_dir) / 'support-error-v30.txt'
            self.assertIn('模拟中文GBK异常栈', err_file.read_text('utf-8'))
            self.assertEqual(list(pathlib.Path(tmp_dir).glob('*.tmp')), [])

            with patch.dict(
                sys.modules,
                {'com.data.cdata.clubid': types.SimpleNamespace(data={1: {'icon': 'a'}})},
            ):
                with patch('os.replace', side_effect=OSError('file locked')):
                    with self.assertRaises(OSError):
                        exec(
                            compile(script, '<honor-lock>', 'exec'),
                            {'__probe_root__': str(probe_dir)},
                        )
            self.assertEqual(list(pathlib.Path(tmp_dir).glob('*.tmp')), [])


if __name__ == '__main__':
    unittest.main()
