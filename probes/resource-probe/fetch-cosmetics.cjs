/** 根据已有公共图片来源补齐外观素材，沿用既有 CommonJS 维护入口。 */
const fs = require('node:fs');
const path = require('node:path');
/** root 从本脚本定位同仓库客户端；folder、dest 保留原有资料与图片位置。 */
const root = path.resolve(__dirname, '../../apps/desktop') + path.sep;
const folder = root + 'src/shared/catalog/data/cosmetics/';
const dest = root + 'public/assets/cosmetics/';
fs.mkdirSync(dest, { recursive: true });
const entries=fs.readdirSync(folder).filter(f=>f.endsWith('.json')).flatMap(f=>JSON.parse(fs.readFileSync(folder+f,'utf8'))).filter(x=>x.imageSource&&/^https:\/\/cbg-yys\.res\.netease\.com\//.test(x.imageSource));let idx=0,ok=0,fail=0;
const SAFE_SEG = /^[a-z0-9_-]{1,64}$/i;
async function worker(){while(idx<entries.length){const e=entries[idx++];if(!SAFE_SEG.test(String(e.kind))||!SAFE_SEG.test(String(e.id))){fail++;continue;}const file=path.join(dest,`${e.kind}-${e.id}.png`);if(fs.existsSync(file)){ok++;continue;}try{const r=await fetch(e.imageSource,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(String(r.status));let bytes=Buffer.from(await r.arrayBuffer());if(bytes.length<100)throw Error('empty');fs.writeFileSync(file,bytes);ok++;}catch{fail++;}if((ok+fail)%250===0)console.log('已处理',ok+fail,'成功',ok,'失败',fail);}}
Promise.all(Array.from({length:20},worker)).then(()=>console.log('完成',ok,'缺失',fail));
