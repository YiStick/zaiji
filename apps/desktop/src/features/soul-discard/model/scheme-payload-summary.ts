/** @file 原生解码游戏御魂方案二维码 `eN...` 载荷，零依赖提取方案类型与全部中文规则目录。 */

/** 从博主二维码载荷中解压出来的可读规则摘要。 */
export interface SchemePayloadSummary {
  /** 二进制协议头标注的方案类别（`0x00` 弃置 / `0x01` 强化）。 */
  readonly kind: 'discard' | 'enhance';
  /** 规则总条数。 */
  readonly ruleCount: number;
  /** 博主亲写的全部中文规则目录名称。 */
  readonly ruleNames: readonly string[];
}

/** 将 Base64 文本转换为字节数组，同时兼容浏览器与 Node.js 运行环境。@param base64 原始 Base64 文本。@returns 原始字节。 */
function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const MAX_INFLATED_SCHEME_BYTES = 16 * 1024 * 1024;
const MAX_SUMMARY_CACHE_ENTRIES = 64;
/** 编码态二维码载荷字符串最大允许字符数（约 192 KiB 压缩体，远大于真实二维码容量上限，阻断超大串主线程阻塞）。 */
export const MAX_ENCODED_SCHEME_PAYLOAD_CHARS = 262_144;

/** 使用 Web 标准 `DecompressionStream('deflate')` 有界解压 zlib 载荷（16 MiB 上限且捕获写入流异常）。@param compressed 压缩字节。@returns 解压后的原始二进制块。 */
export async function inflateZlibBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined')
    throw new Error('当前运行环境不支持 DecompressionStream 解压');
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const payload = new Uint8Array(compressed.byteLength);
  payload.set(compressed);
  let writeError: unknown = null;
  const writePromise = writer
    .write(payload)
    .then(() => writer.close())
    .catch((err: unknown) => {
      writeError = err;
    });
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_INFLATED_SCHEME_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('方案载荷解压体积超出 16 MB 安全上限');
      }
      chunks.push(value);
    }
  } finally {
    await writePromise;
  }
  if (writeError !== null) {
    throw writeError instanceof Error ? writeError : new Error(String(writeError));
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * 解析解压后的 `ES` 二进制游戏方案缓冲区，精确读取方案类别与全部规则条目名称。
 * 协议结构：`[2B "ES"][1B version][13B schemeId][1B kind][repeated: u8 nameLen, name, u8 suitLen, suitBytes, u8 attrLen, attrBytes]`。
 * @param raw 已解压的原始字节流。
 * @returns 方案类型、规则条数与规则名称列表。
 */
export function parseSchemeBinaryBuffer(raw: Uint8Array): SchemePayloadSummary {
  if (raw.byteLength < 17 || raw[0] !== 0x45 || raw[1] !== 0x53)
    throw new Error('方案二进制魔数无效（缺少 ES 头）');
  const kindByte = raw[16];
  if (kindByte !== 0 && kindByte !== 1) throw new Error(`未知方案类型字节：${kindByte}`);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const ruleNames: string[] = [];
  let pos = 17;
  while (pos < raw.byteLength) {
    const nameLen = raw[pos++];
    if (pos + nameLen > raw.byteLength) throw new Error('规则名称长度越界');
    const name = decoder.decode(raw.subarray(pos, pos + nameLen)).trim();
    pos += nameLen;
    if (pos >= raw.byteLength) throw new Error('规则套装段缺失');
    const suitLen = raw[pos++];
    if (pos + suitLen > raw.byteLength) throw new Error('规则套装段长度越界');
    pos += suitLen;
    if (pos >= raw.byteLength) throw new Error('规则属性段缺失');
    const attrLen = raw[pos++];
    if (pos + attrLen > raw.byteLength) throw new Error('规则属性段长度越界');
    pos += attrLen;
    if (name) ruleNames.push(name);
  }
  return {
    kind: kindByte === 0 ? 'discard' : 'enhance',
    ruleCount: ruleNames.length,
    ruleNames,
  };
}

/** 内存缓存已解码的载荷摘要，避免翻页或重开弹框重复解压。 */
const summaryCache = new Map<string, SchemePayloadSummary>();

/**
 * 异步解压并提取博主方案二维码 `eN...` 载荷中的规则目录。
 * @param payload 原始 Base64 zlib 载荷字符串。
 * @returns 可读规则摘要。
 */
export async function decodeSchemePayloadSummary(payload: string): Promise<SchemePayloadSummary> {
  if (typeof payload !== 'string' || payload.length < 4) {
    throw new Error('方案载荷格式无效');
  }
  if (payload.length > MAX_ENCODED_SCHEME_PAYLOAD_CHARS) {
    throw new Error('方案载荷长度超出安全上限');
  }
  const cached = summaryCache.get(payload);
  if (cached) {
    summaryCache.delete(payload);
    summaryCache.set(payload, cached);
    return cached;
  }
  if (!/^eN[A-Za-z0-9+/=]+$/.test(payload)) throw new Error('方案载荷格式无效');
  const raw = await inflateZlibBytes(decodeBase64(payload));
  const summary = parseSchemeBinaryBuffer(raw);
  summaryCache.set(payload, summary);
  while (summaryCache.size > MAX_SUMMARY_CACHE_ENTRIES) {
    const oldest = summaryCache.keys().next().value;
    if (oldest === undefined) break;
    summaryCache.delete(oldest);
  }
  return summary;
}
