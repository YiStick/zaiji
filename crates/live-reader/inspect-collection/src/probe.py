# -*- coding: utf-8 -*-
# 检查指定技能的真实展示字段及素材路径；只读取配置，缺失记录保持空值。
import sys
import json
import os

# skills 是游戏已载入的技能配置模块；out 保存本次探针结果。
skills = sys.modules['com.data.cdata.skill']
out = {}
# skill_id 是已有待核对技能编号，不自动扩展或推测对应角色。
for skill_id in (2731, 2732, 2733, 1003, 6111, 6112, 5931):
    try:
        # value 为一级未觉醒版本；key、field、term 用于筛选实际的展示和图片字段。
        value = skills.getSkillData(skill_id, 1, False)
        out[str(skill_id)] = (
            {
                str(key): str(field)[:300]
                for key, field in value.items()
                if any(
                    term in str(key).lower()
                    for term in ('icon', 'pic', 'skill_name', 'desc', 'image')
                )
            }
            if value
            else None
        )
    except Exception as error:
        # error 归属当前技能，不阻断后续编号核对。
        out[str(skill_id)] = {'error': str(error)}
# 运行位置用于确认素材路径的解析环境，不包含账号身份。
out['cwd'] = os.getcwd()
out['executable'] = sys.executable
# output 是探针的本地资料输出，保持原有文件名与 ASCII 转义约定。
with open(os.path.join(os.path.dirname(__probe_root__), 'skill-icon-probe.json'), 'w') as output:
    json.dump(out, output, ensure_ascii=True)
