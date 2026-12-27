# -*- coding: utf-8 -*-
# 全仓 Python 静态 AST 门禁：覆盖 crates/live-reader 与 probes 全量非测试脚本，固化虚拟定位唯一白名单、禁 import threading 并强制属性调用白名单与零 getattr 动态调用。
import ast
import pathlib
import re
import unittest

READER_ROOT = pathlib.Path(__file__).resolve().parents[1]
REPO_ROOT = READER_ROOT.parents[1]
ALLOWED_STDLIB_MODULES = frozenset(
    '__future__ _thread datetime io json os sys thread time traceback types'.split()
)
FORBIDDEN_READONLY_CALLS = frozenset(('setattr', 'delattr', '__import__', 'exec', 'eval'))
ALLOWED_READONLY_ATTR_CALLS = frozenset(
    (
        'add append datetime decode dirname dumps encode exists flush format_exc get '
        'get_ident getcwd getpid gmtime isdigit isdir isfile items join keys load lower '
        'makedirs open pop remove rename replace rsplit sort split startswith strftime '
        'strip time update utcnow values write'
    ).split()
)
EXPECTED_LOCATION_ATTRS = frozenset(('win32_pos', 'login_lbs_king_location', 'jj_self_pos'))


def _iter_all_readonly_python_files():
    files = []
    for root in (READER_ROOT, REPO_ROOT / 'probes'):
        for path in sorted(root.rglob('*.py')):
            if not set(path.parts) & {'tests', 'target', 'location-agent'}:
                files.append(path)
    return files


def _check_stdlib_only_imports(tree, rel_name, violations):
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.split('.')[0] not in ALLOWED_STDLIB_MODULES:
                    violations.append('%s:%d 禁止导入 %s' % (rel_name, node.lineno, alias.name))
        elif isinstance(node, ast.ImportFrom):
            if (node.module or '').split('.')[0] not in ALLOWED_STDLIB_MODULES:
                violations.append('%s:%d 禁止导入 %s' % (rel_name, node.lineno, node.module))


def _is_getattr_expr(expr):
    if isinstance(expr, ast.Call) and isinstance(expr.func, ast.Name) and expr.func.id == 'getattr':
        return True
    return isinstance(expr, ast.IfExp) and (
        _is_getattr_expr(expr.body) or _is_getattr_expr(expr.orelse)
    )


def scan_readonly_ast(tree, rel_name):
    """审计单棵只读脚本 AST：禁写操作、禁非白名单导入、禁白名单外属性方法调用、禁调用 getattr 返回值。"""
    violations = []
    _check_stdlib_only_imports(tree, rel_name, violations)
    getattr_vars = {
        target.id
        for node in ast.walk(tree)
        if isinstance(node, ast.Assign) and _is_getattr_expr(node.value)
        for target in node.targets
        if isinstance(target, ast.Name)
    }
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and isinstance(node.ctx, (ast.Store, ast.Del)):
            violations.append('%s:%d 禁止属性写删 %s' % (rel_name, node.lineno, node.attr))
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name):
                fn = node.func.id
                if fn in FORBIDDEN_READONLY_CALLS or fn in getattr_vars:
                    violations.append('%s:%d 禁止调用 %s' % (rel_name, node.lineno, fn))
            elif _is_getattr_expr(node.func):
                violations.append('%s:%d 禁止调用 getattr 返回值' % (rel_name, node.lineno))
            elif (
                isinstance(node.func, ast.Attribute)
                and node.func.attr not in ALLOWED_READONLY_ATTR_CALLS
            ):
                violations.append(
                    '%s:%d 禁止调用属性方法 %s' % (rel_name, node.lineno, node.func.attr)
                )
    return violations


class LocationWhitelistAstTests(unittest.TestCase):
    """验证全仓非白名单读取与探针脚本 100% 纯只读、零 threading 泄漏，且虚拟定位严格受控。"""

    def test_all_readonly_agents_and_probes_obey_strict_ast_allowlist(self):
        files = _iter_all_readonly_python_files()
        self.assertGreaterEqual(len(files), 28)
        violations = []
        for path in files:
            rel = path.relative_to(REPO_ROOT).as_posix()
            violations.extend(scan_readonly_ast(ast.parse(path.read_text('utf-8'), rel), rel))
        self.assertEqual(violations, [])

    def test_ast_scanner_rejects_threading_and_direct_or_indirect_game_calls(self):
        for snippet in (
            'import threading\n',
            'skills.getSkillData(2731, 1, False)\n',
            'g = getattr(icons, "getItemIconPathByItemId", None)\ng(1)\n',
            'getattr(player, "sync_self_pos")([1, 2])\n',
            'setattr(player, "win32_pos", (1, 2))\n',
        ):
            self.assertTrue(scan_readonly_ast(ast.parse(snippet), 'bad.py'), snippet)

    def test_location_agent_stays_strictly_within_controlled_whitelist(self):
        files = sorted((READER_ROOT / 'location-agent' / 'src').glob('*.py'))
        self.assertEqual(
            [p.name for p in files],
            ['location.py', 'location_store.py', 'location_sync.py', 'location_values.py'],
        )
        violations, constants = [], {}
        loc_attrs = ALLOWED_READONLY_ATTR_CALLS | frozenset(
            ('allocate_lock', 'clear', 'exc_info', 'sleep')
        )
        for path in files:
            rel = path.relative_to(READER_ROOT).as_posix()
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=rel)
            _check_stdlib_only_imports(tree, rel, violations)
            for stmt in tree.body:
                if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1:
                    t = stmt.targets[0]
                    if isinstance(t, ast.Name) and t.id in ('LOCATION_TARGETS', 'STORE_ATTRIBUTE'):
                        constants[t.id] = ast.literal_eval(stmt.value)
            for node in ast.walk(tree):
                if isinstance(node, ast.Attribute) and isinstance(node.ctx, (ast.Store, ast.Del)):
                    violations.append('%s:%d 禁止裸属性赋值 %s' % (rel, node.lineno, node.attr))
                elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    fn = node.func.id
                    if fn in ('__import__', 'exec', 'eval'):
                        violations.append('%s:%d 禁止调用 %s' % (rel, node.lineno, fn))
                    elif fn == 'setattr' and path.name not in ('location.py', 'location_store.py'):
                        violations.append('%s:%d 非授权调用 setattr' % (rel, node.lineno))
                    elif fn == 'delattr' and path.name != 'location_store.py':
                        violations.append('%s:%d 非授权调用 delattr' % (rel, node.lineno))
                elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                    if node.func.attr not in loc_attrs:
                        violations.append(
                            '%s:%d 非授权属性方法 %s' % (rel, node.lineno, node.func.attr)
                        )
                elif isinstance(node, ast.Attribute) and node.attr in (
                    'performFunctionInCocosThread',
                    'sync_self_pos',
                ):
                    if path.name != 'location_sync.py':
                        violations.append('%s:%d 非授权访问 %s' % (rel, node.lineno, node.attr))
        self.assertEqual(violations, [])
        self.assertEqual(
            frozenset(r[0] for r in constants.get('LOCATION_TARGETS', ())), EXPECTED_LOCATION_ATTRS
        )
        self.assertEqual(constants.get('STORE_ATTRIBUTE'), '_zaiji_location_original')

    def test_live_agent_lib_rs_separates_embedded_scripts_with_explicit_newlines(self):
        lib_rs = (READER_ROOT / 'agent' / 'src' / 'lib.rs').read_text(encoding='utf-8')
        self.assertGreaterEqual(len(re.findall(r'include_str!\("([^"]+\.py)"\)', lib_rs)), 13)
        self.assertEqual(
            re.findall(r'include_str!\("[^"]+\.py"\)\s*,\s*include_str!\("[^"]+\.py"\)', lib_rs),
            [],
        )


if __name__ == '__main__':
    unittest.main()
