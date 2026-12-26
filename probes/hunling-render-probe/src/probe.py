# 只读登记主角静态图像在包内的公共路径元数据（严禁异线程调用 cc.Image，交由离线提取器解包）。
import json
import os
import traceback

out = {}
models = ((10, '01'), (11, '02'), (12, '03'), (13, '04'), (15, '05'), (16, '06'))
try:
    for identifier, code in models:
        source = 'ui/yaoguaibody/pic_zhujue%s.png' % code
        out[identifier] = {'source': source, 'saved': False, 'mode': 'metadata-only'}
except Exception:
    out['error'] = traceback.format_exc()

output_path = os.path.join(__probe_root__, 'role-export-%d.json' % os.getpid())
tmp_path = '%s.%d.tmp' % (output_path, os.getpid())
raw_bytes = json.dumps(out, ensure_ascii=True, allow_nan=False, indent=2).encode('utf-8')
with open(tmp_path, 'wb') as output:
    output.write(raw_bytes)
    output.flush()
if hasattr(os, 'replace'):
    os.replace(tmp_path, output_path)
else:
    if os.path.exists(output_path):
        os.remove(output_path)
    os.rename(tmp_path, output_path)
