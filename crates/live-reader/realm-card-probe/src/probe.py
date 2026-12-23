# 从游戏图像接口导出已核实编号的公共结界卡素材，不访问玩家对象、账号或登录数据。
import importlib
import io
import json
import os
import sys
import traceback

# root 是本开发维护任务的独立输出，request 仅含公共编号、名称、星级。
root = os.path.join(os.path.dirname(__probe_root__), 'realm-card-export-v1')
if not os.path.isdir(root):
    os.makedirs(root)


def _write_utf8(path, text):
    """兼容游戏内 Python 2.7（str/unicode）与 Python 3 的 UTF-8 二进制安全写盘。"""
    data = text.encode('utf-8') if not isinstance(text, bytes) else text
    with open(path, 'wb') as output:
        output.write(data)


try:
    with io.open(os.path.join(root, 'request.json'), 'r', encoding='utf-8') as source:
        request = json.load(source)
    # icons、cc 是游戏公共物品图标接口与图像解码器。
    icons = importlib.import_module('ui.ItemIcon')
    cc = importlib.import_module('cc')
    # cards 只包含当前客户端公共结界卡定义，用于比对静态资料的名称、星级及素材字段。
    cards = importlib.import_module('com.data.cdata.JJCard')
    _write_utf8(
        os.path.join(root, 'catalog-v3.json'),
        json.dumps(
            {
                'fields': [name for name in dir(cards) if not name.startswith('_')],
                'data': [
                    {'id': int(key), 'config': dict(cards.data.get(key).items())}
                    for key in cards.data
                ],
            },
            ensure_ascii=False,
            default=str,
        ),
    )
    out = []
    for entry in request:
        # item_id、row 是当前已核实编号及本项结果，失败只影响该图标。
        item_id = int(entry['id'])
        row = {'id': item_id, 'name': entry['name'], 'star': entry['star'], 'saved': False}
        try:
            # config 只核对公共资料，不从相邻编号猜测名称或图片路径。
            config = cards.data.get(item_id) or {}
            row['configuredName'] = config.get('name')
            if config.get('name') != entry['name'] or config.get('star') != entry['star']:
                raise ValueError('当前游戏定义与请求名称或星级不一致')
            row['source'] = icons.getItemIconPathByItemId(item_id)
            if not isinstance(row['source'], str) or not row['source']:
                raise ValueError('游戏未返回明确的图像路径')
            # image、loaded、target 是原图像、真实解码状态及独立导出目标。
            image = cc.Image.create()
            loaded = image.initWithImageFile(row['source'])
            target = os.path.join(root, '%s.png' % item_id)
            row['saved'] = bool(image.saveToFile(target)) if loaded else False
        except Exception as error:
            row['error'] = repr(error)
        out.append(row)
    # result 只包含公共图标来源和导出状态；modules 辅助核实结界卡公共配置入口。
    result = {
        'icons': out,
        'modules': [
            name
            for name in sys.modules
            if name.startswith('com.data.cdata.')
            and ('jiejie' in name.lower() or 'card' in name.lower())
        ],
    }
    _write_utf8(os.path.join(root, 'result-v4.json'), json.dumps(result, ensure_ascii=False))
except Exception:
    _write_utf8(os.path.join(root, 'error.txt'), traceback.format_exc())
