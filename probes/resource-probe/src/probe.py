# 导出游戏已加载的契灵公共配置；目录由 Rust 在构建时注入，不读取角色账号对象。
import json
import os
import sys

# out 保存实际模块字段和配置，未加载或缺失项保留原有失败信息。
out = {}
for module_name in ('com.data.cdata.hunling_base', 'com.data.cdata.hunling_mark'):
    try:
        # module、identifiers 是公共配置模块与已核实的待导出编号。
        module = sys.modules[module_name]
        identifiers = range(100, 108) if 'base' in module_name else range(1, 11)
        out[module_name] = {
            'members': [name for name in dir(module) if not name.startswith('_')],
            'rows': {},
        }
        for identifier in identifiers:
            # value 为当前配置原始条目，不从相邻编号推测缺失数据。
            value = module.data.get(identifier)
            out[module_name]['rows'][str(identifier)] = (
                {str(key): repr(field)[:600] for key, field in value.items()} if value else None
            )
    except Exception as error:
        out[module_name] = {'error': repr(error)}

# output_path、output 仅保存公共配置结果，保留原有按 PID 区分的文件名。
output_path = os.path.join(__probe_root__, 'hunling-config-%d.json' % os.getpid())
with open(output_path, 'w') as output:
    json.dump(out, output, ensure_ascii=True)
