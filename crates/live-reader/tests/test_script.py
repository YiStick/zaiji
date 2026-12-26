# 验证 Rust 实际嵌入顺序下的 Python 脚本能运行，分类异常不会中断资源读取。
import json
import os
import pathlib
import re
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

# SOURCE 指向实际脚本与 Rust 入口，防止测试与构建使用不同的嵌入顺序。
SOURCE = pathlib.Path(__file__).resolve().parents[1] / 'agent' / 'src'


# 最小账号替身，类型名符合主脚本的账号识别前置条件。
class ClientAvatar:
    # self 为模拟账号；仅提供离线验证需要的实际资源数据。
    def __init__(self):
        # currency 是实际资源；其余分类故意使用无效容器，验证错误隔离。
        self.currency = {12345: 6}
        self.heroes = None
        self.inventory = None
        self.myJiejieCardDataDict = None


# 使用真实 Rust include_str 清单执行组合脚本，不连接真实解释器。
class ScriptTests(unittest.TestCase):
    # self 为测试实例；验证函数声明、兼容类型初始化和资源调用的顺序。
    def test_embedded_script_order_and_category_isolation(self):
        # filenames 按 Rust 入口声明顺序解析；script 为实际嵌入内容。
        filenames = re.findall(
            r'include_str!\("([^"]+\.py)"\)', (SOURCE / 'lib.rs').read_text(encoding='utf-8')
        )
        self.assertTrue(filenames)
        script = '\n'.join(
            (SOURCE / filename).read_text(encoding='utf-8') for filename in filenames
        )
        # namespace 接收输出结果；在真实中文带空格临时目录验证原子落盘。
        with tempfile.TemporaryDirectory(prefix='读取 测试-') as tmp_dir:
            namespace = {'__reader_root__': tmp_dir}
            with patch.dict(
                sys.modules, {'Globals': types.SimpleNamespace(player1=ClientAvatar())}
            ):
                exec(compile(script, '<embedded-agent>', 'exec'), namespace)
            out_path = pathlib.Path(tmp_dir) / ('result-%d.json' % os.getpid())
            result = json.loads(out_path.read_text(encoding='utf-8'))
        # result 的资源分类成功，其余读取错误如实保留，账号定位仍然有效。
        self.assertTrue(result['ok'])
        self.assertEqual(result['items'], [{'id': 12345, 'amount': 6}])
        self.assertIn('heroes', result['errors'])
        self.assertIn('souls', result['errors'])
        self.assertIsNone(result['realm_cards'])


if __name__ == '__main__':
    unittest.main()
