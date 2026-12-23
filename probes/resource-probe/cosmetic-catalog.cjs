/** 从已有本机参考资料生成外观静态目录，沿用既有 CommonJS 维护入口。 */
const fs = require('node:fs');
const path = require('node:path');
/** root 从脚本位置定位本仓库客户端，不使用旧开发机路径。 */
const root = path.resolve(__dirname, '../../apps/desktop') + path.sep;
const docs = JSON.parse(fs.readFileSync(process.env.APPDATA + '/com.yys.analysis/reference-data-v1/stable/current.json')).documents.cosmetics.entries;
const valid = docs.filter(x => ['skin','frame','yard','battle'].includes(x.kind));
const folder = root + 'src/shared/catalog/data/cosmetics/';
fs.mkdirSync(folder,{recursive:true});
for(let i=0;i<valid.length;i+=100) {
 const list=valid.slice(i,i+100).map(({id,kind,name,ownerName,category,tags,imageSource,collectible})=>({id,kind,name,ownerName,category,tags,imageSource,collectible}));
 fs.writeFileSync(folder+String(Math.floor(i/100)+1).padStart(2,'0')+'.json','[\n'+list.map(x=>'  '+JSON.stringify(x)).join(',\n')+'\n]\n');
}
console.log('资料',valid.length);
