# 按已核实的公共路径导出主角图像，输出目录由 Rust 在构建时注入，不依赖游戏当前目录。
import json
import os
import sys

# out、cc、models 分别为结果、游戏图像模块及已有角色编号与资源后缀。
out = {}
cc = sys.modules['cc']
models = ((10, '01'), (11, '02'), (12, '03'), (13, '04'), (15, '05'), (16, '06'))
for identifier, code in models:
    try:
        # source、image、loaded 是原资源路径、解码对象和实际加载结果。
        source = 'ui/yaoguaibody/pic_zhujue%s.png' % code
        image = cc.Image.create()
        loaded = image.initWithImageFile(source)
        record = {'source': source, 'loaded': loaded}
        if loaded:
            record['size'] = [image.getWidth(), image.getHeight()]
            record['saved'] = image.saveToFile(
                os.path.join(__probe_root__, 'role-%d.png' % identifier), False
            )
        out[identifier] = record
    except Exception as error:
        out[identifier] = {'error': repr(error)}

# output_path、output 保留原有按 PID 区分的结果名称与 ASCII 转义格式。
output_path = os.path.join(__probe_root__, 'role-export-%d.json' % os.getpid())
with open(output_path, 'w') as output:
    json.dump(out, output, ensure_ascii=True, indent=2)
