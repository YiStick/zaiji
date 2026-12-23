# -*- coding: utf-8 -*-
# 从真实应援配置提取已存在的图标，保留来源与逐条失败原因，不修改游戏状态。
import json
import os
import cc
import traceback

# reader_root、repo_root、image_root 从编译时工程位置定位结果与客户端图标目录，不使用旧开发机绝对路径。
reader_root = os.path.dirname(__probe_root__)
repo_root = os.path.dirname(os.path.dirname(reader_root))
image_root = os.path.join(repo_root, 'apps', 'desktop', 'public', 'assets', 'badge-support')

try:
    from com.data.cdata import clubid

    # out 按配置顺序收集提取结果；i、config 分别为应援编号与实际配置。
    out = []
    for i in clubid.data:
        config = clubid.data.get(i) or {}
        # icon、name 仅使用当前条目提供的路径编号与名称，不从相邻条目推测。
        icon = config.get('icon')
        name = config.get('name')
        if not icon:
            continue
        try:
            # path、image、loaded 是原始素材地址、游戏图像对象和实际读取结果。
            path = 'icon/yingyuan/%s.png' % icon
            image = cc.Image.create()
            loaded = image.initWithImageFile(path)
            # saved 仅在真实图像读取成功后尝试输出，保留原有目标目录。
            saved = (
                bool(image.saveToFile(os.path.join(image_root, '%s.png' % i))) if loaded else False
            )
            out.append({'id': i, 'name': name, 'source': path, 'saved': saved})
        except Exception as error:
            # error 只影响本条资源，后续条目继续处理。
            out.append(
                {'id': i, 'name': name, 'source': path, 'saved': False, 'error': repr(error)}
            )
    # output 是本次探针输出，不包含账号读取快照。
    with open(os.path.join(reader_root, 'support-images-v30.json'), 'w') as output:
        json.dump(out, output, ensure_ascii=True)
except Exception:
    # output 保存顶层配置或文件错误，不把未完成提取当成成功。
    with open(os.path.join(reader_root, 'support-error-v30.txt'), 'w') as output:
        output.write(traceback.format_exc())
