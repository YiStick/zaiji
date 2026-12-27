# 静态 AST 门禁：固化虚拟定位（location-agent）唯一受控白名单边界，并强制非白名单脚本 100% 纯只读。
import ast
import pathlib
import re
import unittest

READER_ROOT = pathlib.Path(__file__).resolve().parents[1]
ALLOWED_STDLIB_MODULES = frozenset(
    ('__future__', 'datetime', 'io', 'json', 'os', 'sys', 'threading', 'time', 'traceback', 'types')
)
FORBIDDEN_READONLY_CALLS = frozenset(('setattr', 'delattr', '__import__', 'exec', 'eval'))
FORBIDDEN_GAME_METHODS = frozenset(
    (
        'getCurrency',
        'entity_get_param',
        'sync_self_pos',
        'performFunctionInCocosThread',
        'saveToFile',
    )
)
EXPECTED_LOCATION_ATTRS = frozenset(('win32_pos', 'login_lbs_king_location', 'jj_self_pos'))


def _iter_readonly_agent_files():
    files = sorted((READER_ROOT / 'agent' / 'src').glob('*.py'))
    files.extend(sorted((READER_ROOT / 'identity-agent' / 'src').glob('*.py')))
    files.append(READER_ROOT / 'foster_records.py')
    files.append(READER_ROOT / 'foster_rewards.py')
    return files


def _check_stdlib_only_imports(tree, rel_name, violations):
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                top = alias.name.split('.')[0]
                if top not in ALLOWED_STDLIB_MODULES:
                    violations.append(
                        '%s:%d 禁止异线程导入 %s' % (rel_name, node.lineno, alias.name)
                    )
        elif isinstance(node, ast.ImportFrom):
            top = (node.module or '').split('.')[0]
            if top not in ALLOWED_STDLIB_MODULES:
                violations.append('%s:%d 禁止异线程导入 %s' % (rel_name, node.lineno, node.module))


class LocationWhitelistAstTests(unittest.TestCase):
    """验证非白名单读取脚本零写操作/零异线程导入，且虚拟定位严格收敛于受控白名单靶点。"""

    def test_readonly_agents_have_zero_mutations_imports_or_game_calls(self):
        files = _iter_readonly_agent_files()
        self.assertGreaterEqual(len(files), 14)
        violations = []
        for path in files:
            rel = path.relative_to(READER_ROOT).as_posix()
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=rel)
            _check_stdlib_only_imports(tree, rel, violations)
            for node in ast.walk(tree):
                if isinstance(node, ast.Attribute) and isinstance(node.ctx, (ast.Store, ast.Del)):
                    violations.append('%s:%d 禁止属性写入或删除 %s' % (rel, node.lineno, node.attr))
                elif isinstance(node, ast.Call):
                    if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_READONLY_CALLS:
                        violations.append('%s:%d 禁止调用 %s' % (rel, node.lineno, node.func.id))
                    elif (
                        isinstance(node.func, ast.Attribute)
                        and node.func.attr in FORBIDDEN_GAME_METHODS
                    ):
                        violations.append(
                            '%s:%d 禁止调用游戏方法 %s' % (rel, node.lineno, node.func.attr)
                        )
        self.assertEqual(violations, [])

    def test_location_agent_stays_strictly_within_controlled_whitelist(self):
        loc_dir = READER_ROOT / 'location-agent' / 'src'
        files = sorted(loc_dir.glob('*.py'))
        self.assertEqual(
            [p.name for p in files],
            ['location.py', 'location_store.py', 'location_sync.py', 'location_values.py'],
        )
        violations = []
        constants = {}
        for path in files:
            rel = path.relative_to(READER_ROOT).as_posix()
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=rel)
            _check_stdlib_only_imports(tree, rel, violations)
            for stmt in tree.body:
                if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1:
                    target = stmt.targets[0]
                    if isinstance(target, ast.Name) and target.id in (
                        'LOCATION_TARGETS',
                        'STORE_ATTRIBUTE',
                    ):
                        constants[target.id] = ast.literal_eval(stmt.value)
            for node in ast.walk(tree):
                if isinstance(node, ast.Attribute) and isinstance(node.ctx, (ast.Store, ast.Del)):
                    violations.append('%s:%d 禁止裸属性赋值 %s' % (rel, node.lineno, node.attr))
                elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    fn = node.func.id
                    if fn in ('__import__', 'exec', 'eval'):
                        violations.append('%s:%d 禁止调用 %s' % (rel, node.lineno, fn))
                    elif fn == 'setattr' and path.name not in ('location.py', 'location_store.py'):
                        violations.append('%s:%d 非授权文件调用 setattr' % (rel, node.lineno))
                    elif fn == 'delattr' and path.name != 'location_store.py':
                        violations.append('%s:%d 非授权文件调用 delattr' % (rel, node.lineno))
                elif isinstance(node, ast.Attribute) and node.attr in (
                    'performFunctionInCocosThread',
                    'sync_self_pos',
                ):
                    if path.name != 'location_sync.py':
                        violations.append('%s:%d 非授权文件访问 %s' % (rel, node.lineno, node.attr))
        self.assertEqual(violations, [])
        target_attrs = frozenset(row[0] for row in constants.get('LOCATION_TARGETS', ()))
        self.assertEqual(target_attrs, EXPECTED_LOCATION_ATTRS)
        self.assertEqual(constants.get('STORE_ATTRIBUTE'), '_zaiji_location_original')

    def test_live_agent_lib_rs_separates_embedded_scripts_with_explicit_newlines(self):
        lib_rs = (READER_ROOT / 'agent' / 'src' / 'lib.rs').read_text(encoding='utf-8')
        includes = re.findall(r'include_str!\("([^"]+\.py)"\)', lib_rs)
        self.assertGreaterEqual(len(includes), 13)
        # 相邻两个 include_str! 之间必须存在显式 "\n" 分隔符，防止脚本末尾缺换行导致语法粘连。
        adjacent_without_newline = re.findall(
            r'include_str!\("[^"]+\.py"\)\s*,\s*include_str!\("[^"]+\.py"\)',
            lib_rs,
        )
        self.assertEqual(adjacent_without_newline, [])


if __name__ == '__main__':
    unittest.main()
