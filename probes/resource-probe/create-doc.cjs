/** 根据本仓库的公共资料重新生成编号索引，沿用既有 CommonJS 维护入口。 */
const fs = require('node:fs');
const path = require('node:path');
/** root 从当前脚本定位同仓库客户端，不依赖盘符或执行目录。 */
const root = path.resolve(__dirname, '../../apps/desktop') + path.sep;
const base = root + 'src/shared/catalog/data/';
const out = root + 'docs/编号索引/';
/** 直接加载已维护的数据导出，避免正则只识别单行分组而漏掉格式化后的资源。 */
const { resourceNamesById } = require(root + 'src/features/account-read/model/resource-names.ts');
const { resourceGroups } = require(root + 'src/features/account-read/model/resource-groups.ts');
/** names 为名称到真实资源编号的索引；所有分组在写任何文件前完成编号校验。 */
const names = new Map(Object.entries(resourceNamesById).map(([id, name]) => [name, id]));
/** 限时符咒由游戏条目的名称匹配，当前未维护固定编号，明确引用实际 id，不借用普通符咒编号。 */
const dynamicNames = new Map([['神秘的符咒·限时', '以游戏读取条目的 id 为准']]);
for (const section of resourceGroups) {
  for (const name of section.names) {
    if (!names.has(name) && !dynamicNames.has(name)) throw new Error('缺少编号: ' + name);
  }
}
fs.mkdirSync(out, { recursive: true });
const hero = fs.readdirSync(base + 'shikigami-catalog').filter(f => f.endsWith('.json')).flatMap(f => Object.entries(JSON.parse(fs.readFileSync(base + 'shikigami-catalog/' + f, 'utf8')))).sort((a,b) => Number(a[0])-Number(b[0]));
for (let page = 0; page < Math.ceil(hero.length / 150); page++) {
  const rows = hero.slice(page * 150, (page + 1) * 150);
  const title = `# 式神类型编号索引（${page + 1}）\n\n本表按游戏式神类型编号排序，来自项目的 \`src/shared/catalog/data/shikigami-catalog/*.json\`。它是资料快照，不表示账号持有或历史收录；实例编号、技能等级及数量需读取账号。头像和来源说明见[式神资料说明](../../src/shared/catalog/data/资料说明.md)。\n\n| 类型 ID | 名称 | 稀有度／分类 |\n| --- | --- | --- |\n`;
  fs.writeFileSync(out + `式神编号-${page + 1}.md`, title + rows.map(([id,x])=>`| ${id} | ${x.name ?? '未记录'} | ${x.rarity ?? '未记录'} |`).join('\n') + '\n');
}
const souls = Object.entries(JSON.parse(fs.readFileSync(base + 'soul-catalog.json','utf8'))).sort((a,b)=>Number(a[0])-Number(b[0]));
fs.writeFileSync(out + '御魂套装编号.md', '# 御魂套装编号索引\n\n本表来自 `src/shared/catalog/data/soul-catalog.json`，来源为本地痒痒熊参考项目前端的套装资料。编号为套装 `suitId`，不是御魂实例 `uid`、类型 `equipId` 或物品 `itemId`；已读取的名称优先于此表，未知编号不猜测。字段及位置规则见[御魂数据映射](../御魂映射.md)。\n\n| 套装 ID | 名称 |\n| --- | --- |\n' + souls.map(([id,name])=>`| ${id} | ${name} |`).join('\n') + '\n');
let content='# 资产盘点资源编号索引\n\n本表记录“资产盘点”中使用的资源类型 ID 与显示名称；数量来自当前选中角色的读取快照，不是固定资料。项目映射以 `resource-names.ts` 为准，分组以 `resource-groups.ts` 为准。\n\n';
for (const section of resourceGroups) {
  content += `## ${section.title}\n\n| 资源 ID | 盘点显示名称 |\n| --- | --- |\n`;
  for (const name of section.names) content += `| ${names.get(name) ?? dynamicNames.get(name)} | ${name} |\n`;
  content += '\n';
}
content+='## 数据来源与读取边界\n\n- 21 项通过四个角色同期快照与平安志数据逐项交叉匹配；樱饼和御灵券另与本地参考项目字段一致。其余编号由游戏客户端资源配置核对。详见[资源编号比对说明](../../src/features/account-read/model/资源编号说明.md)。\n- `player.currency` 提供编号和数量，游戏配置提供名称。未收录 SSR、SP 和 SP/SSR 符咒的盘点名称与配置名称有差异，按已核对编号关联。\n- 未收录 SP/SSR 符咒（490017）及三张皮肤兑换券可能不在 `currency` 字典中；读取器用游戏 `getCurrency` 查询，返回有效数量才写入。与限定未收录 SP/SSR（490008）是不同编号。\n- 旧快照不包含新增查询结果；失败、未读取、未知编号或未核对的名称不得按零处理。游戏更新后应重新核对配置与读取结果。\n- 图标来源为用户提供的平安志截图，见[图标资料说明](../../public/assets/resources/资料说明.md)。\n';
fs.writeFileSync(out+'资产盘点资源编号.md',content);
console.log(JSON.stringify({hero:hero.length,souls:souls.length,resources:resourceGroups.reduce((count, group)=>count + group.names.length,0)}));
