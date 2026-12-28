# -*- coding: utf-8 -*-
"""基于实机快照 `fixtures/resource-api-v17.json` 的减法白名单 NeoX `cc` 引擎替身。

凡未出现在实机导出符号表中的类、方法或函数（例如标准 Cocos2d-x 存在但阴阳师 NeoX 桌面端缺失的
`cc.Director.getScheduler` / `performFunctionInCocosThread`），一律禁止挂载，访问即抛 `AttributeError`
（`getattr(..., name, None)` 返回 `None`），杜绝测试替身“无中生有”掩盖实机缺失。
"""

import json
import os

_VERIFIED_CC_CLASS_KEYS = ('Director', 'FileUtils', 'Image')


def _load_real_machine_cc_manifest():
    """从受 Git 跟踪的 `tests/fixtures/resource-api-v17.json` 加载实机 `cc` 模块导出符号表。"""
    here = os.path.dirname(os.path.abspath(__file__))
    manifest_path = os.path.join(here, 'fixtures', 'resource-api-v17.json')
    with open(manifest_path, 'rb') as fh:
        return json.loads(fh.read().decode('utf-8'))


class _StrictSymbolObject(object):
    """严格受限于实机方法名集合的对象替身，未收录属性（含 Py2.7 非 ASCII bytes）一律触发标准 `AttributeError`。"""

    def __init__(self, class_name, allowed_methods, method_impls=None):
        object.__setattr__(self, '_class_name', class_name)
        object.__setattr__(self, '_allowed', frozenset(allowed_methods))
        object.__setattr__(self, '_impls', dict(method_impls or {}))

    def __getattribute__(self, name):
        lookup = name
        if isinstance(lookup, bytes):
            try:
                lookup = lookup.decode('ascii')
            except UnicodeDecodeError:
                cls_name = object.__getattribute__(self, '_class_name')
                raise AttributeError(
                    "StrictEngineMock: real-machine '%s' has no non-ASCII attribute" % cls_name
                )
        if lookup in ('_class_name', '_allowed', '_impls', '__class__', '__dict__'):
            return object.__getattribute__(self, lookup)
        allowed = object.__getattribute__(self, '_allowed')
        if lookup not in allowed:
            cls_name = object.__getattribute__(self, '_class_name')
            raise AttributeError(
                "StrictEngineMock: real-machine '%s' has no attribute '%s'" % (cls_name, lookup)
            )
        impls = object.__getattribute__(self, '_impls')
        if lookup in impls:
            return impls[lookup]

        def _noop(*_args, **_kwargs):
            return None

        return _noop

    def __setattr__(self, name, _value):
        cls_name = object.__getattribute__(self, '_class_name')
        raise AttributeError("StrictEngineMock: mutating '%s.%s' is forbidden" % (cls_name, name))


def build_strict_neox_cc_module(extra_director_methods=None):
    """按 `fixtures/resource-api-v17.json` 构造只含实机已核实 `cc` 类符号的模块替身。

    :param extra_director_methods: 可选注入到 `Director` 实例的附加方法（仅用于单测对照假设分支）。
    :returns: 严格受限的 `cc` 模块替身对象。
    """
    manifest = _load_real_machine_cc_manifest()
    raw_director = set(manifest.get('Director', []))
    instance_methods = set(m for m in raw_director if m != 'getInstance')
    instance_impls = {}
    if extra_director_methods:
        for key, fn in extra_director_methods.items():
            instance_methods.add(key)
            instance_impls[key] = fn

    director_instance = _StrictSymbolObject('cc.DirectorInstance', instance_methods, instance_impls)
    director_cls = _StrictSymbolObject(
        'cc.Director', raw_director, {'getInstance': lambda: director_instance}
    )

    raw_file_utils = set(manifest.get('FileUtils', []))
    fu_instance_methods = set(m for m in raw_file_utils if m != 'getInstance')
    file_utils_instance = _StrictSymbolObject('cc.FileUtilsInstance', fu_instance_methods)
    file_utils_cls = _StrictSymbolObject(
        'cc.FileUtils', raw_file_utils, {'getInstance': lambda: file_utils_instance}
    )

    image_cls = _StrictSymbolObject('cc.Image', set(manifest.get('Image', [])))
    top_impls = {
        'Director': director_cls,
        'FileUtils': file_utils_cls,
        'Image': image_cls,
    }
    top_allowed = set(k for k in _VERIFIED_CC_CLASS_KEYS if k in manifest)
    return _StrictSymbolObject('cc', top_allowed, top_impls)
