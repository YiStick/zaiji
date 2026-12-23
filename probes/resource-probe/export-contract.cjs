/** 从已有本机参考资料导出契灵说明，沿用既有 CommonJS 维护入口。 */
const fs = require('node:fs');
const path = require('node:path');
/** source 是旧维护流程的本地参考文件，不作为客户端运行或构建依赖。 */
const source = path.join(process.env.APPDATA, 'com.yys.analysis/reference-data-v1/stable/current.json');
/** catalog、entries 保留原有契灵名称和说明，不推测缺失字段。 */
const catalog = JSON.parse(fs.readFileSync(source, 'utf8')).documents['contract-spirits'];
const entries = Object.entries(catalog.entries).map(
  ([id, value]) => `  ${JSON.stringify(id)}: ${JSON.stringify({ name: value.name, desc: value.desc })}`,
);
/** target 从脚本位置定位同仓库资料，迁移后不再写入旧工作区路径。 */
const target = path.resolve(__dirname, '../../apps/desktop/src/shared/catalog/data/contract-spirits.json');
fs.writeFileSync(target, '{\n' + entries.join(',\n') + '\n}\n');
