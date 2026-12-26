/** @file 从已核实公共图片来源按白名单补齐外观素材：禁重定向、限制体积并校验真实位图魔数。 */
const fs = require('node:fs');
const path = require('node:path');

const ALLOWED_PREFIX = /^https:\/\/cbg-yys\.res\.netease\.com\//;
const SAFE_SEG = /^[a-z0-9_-]{1,64}$/i;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** 校验响应缓冲区是否为合法的 PNG、WebP 或 JPEG 位图（拦截 HTML/SVG/错误页走私）。 */
function hasVerifiedBitmapMagic(buf) {
  if (buf.length < 16) return false;
  const isPng = buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const isWebp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isPng || isWebp || isJpeg;
}

/** 流式读取响应体并强制施加最大字节上限，避免超大响应导致内存耗尽。 */
async function readBoundedBytes(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`响应声明体积超限：${declared}`);
  }
  if (!response.body) {
    throw new Error('响应缺少可读字节流');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error(`响应流实际体积超出 ${maxBytes} 字节上限`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

/** root 从本脚本定位同仓库客户端；folder、dest 保留原有资料与图片位置。 */
const root = path.resolve(__dirname, '../../apps/desktop') + path.sep;
const folder = root + 'src/shared/catalog/data/cosmetics/';
const dest = root + 'public/assets/cosmetics/';
fs.mkdirSync(dest, { recursive: true });

const entries = fs
  .readdirSync(folder)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(fs.readFileSync(folder + f, 'utf8')))
  .filter((x) => x.imageSource && ALLOWED_PREFIX.test(x.imageSource));

let idx = 0;
let ok = 0;
let fail = 0;

async function worker() {
  while (idx < entries.length) {
    const e = entries[idx++];
    if (!SAFE_SEG.test(String(e.kind)) || !SAFE_SEG.test(String(e.id))) {
      fail++;
      continue;
    }
    const file = path.join(dest, `${e.kind}-${e.id}.png`);
    if (fs.existsSync(file)) {
      ok++;
      continue;
    }
    const tmpFile = `${file}.${process.pid}.${idx}.tmp`;
    try {
      const res = await fetch(e.imageSource, {
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const bytes = await readBoundedBytes(res, MAX_IMAGE_BYTES);
      if (bytes.length < 100 || !hasVerifiedBitmapMagic(bytes)) {
        throw new Error('invalid-bitmap-magic');
      }
      fs.writeFileSync(tmpFile, bytes);
      fs.renameSync(tmpFile, file);
      ok++;
    } catch {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      fail++;
    }
    if ((ok + fail) % 250 === 0) {
      console.log('已处理', ok + fail, '成功', ok, '失败', fail);
    }
  }
}

Promise.all(Array.from({ length: 20 }, worker)).then(() =>
  console.log('完成', ok, '缺失', fail),
);
