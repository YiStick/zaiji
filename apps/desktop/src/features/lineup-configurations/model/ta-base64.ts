/**
 * @file 提供纯 Uint8Array 的 Base64 与 Base64URL 编解码工具，兼容浏览器与 Node 环境。
 */

/** 标准 Base64 字符表。 */
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 将字节数组编码为标准 Base64 或 Base64URL 字符串。@param bytes 原始字节。@param urlSafe 是否输出 Base64URL。@returns 编码文本。 */
export function bytesToBase64(bytes: Uint8Array, urlSafe = false): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    parts.push(
      B64_CHARS[(triplet >>> 18) & 63],
      B64_CHARS[(triplet >>> 12) & 63],
      has1 ? B64_CHARS[(triplet >>> 6) & 63] : '=',
      has2 ? B64_CHARS[triplet & 63] : '=',
    );
  }
  const text = parts.join('');
  return urlSafe ? text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') : text;
}

/** 解码标准 Base64 或 Base64URL 字符串。@param raw 输入字符串。@returns 原始字节。 */
export function base64ToBytes(raw: string): Uint8Array {
  const clean = raw.replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/');
  if (!clean || /[^A-Za-z0-9+/=]/.test(clean)) throw new Error('Base64 编码包含非法字符');
  const padded = clean.padEnd(Math.ceil(clean.length / 4) * 4, '=');
  const out: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = B64_CHARS.indexOf(padded[i]);
    const c1 = B64_CHARS.indexOf(padded[i + 1]);
    const c2 = padded[i + 2] === '=' ? -1 : B64_CHARS.indexOf(padded[i + 2]);
    const c3 = padded[i + 3] === '=' ? -1 : B64_CHARS.indexOf(padded[i + 3]);
    if (c0 < 0 || c1 < 0) throw new Error('Base64 载荷格式无效');
    out.push((c0 << 2) | (c1 >>> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >>> 2));
    if (c2 >= 0 && c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}
