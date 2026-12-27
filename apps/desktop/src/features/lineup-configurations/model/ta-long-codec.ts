/**
 * @file 100% 纯本地离线双向 `#TA#` 官方阵容长码编解码引擎（#TA# + Base64(zlib(MessagePack))）。
 */
import type { LineupDocument, LineupVariant, TaPreservedMeta } from './lineup-types';
import {
  BASELINE_TA_META,
  bytesToHex,
  createVerifiedBaselineTaSample,
  hexToBytes,
} from './ta-baseline-sample';
import {
  base64ToBytes,
  bytesToBase64,
  collectUnsupportedByTaFields,
  decodeTaOnmyojiSlot,
  decodeTaShikigamiSlot,
  encodeTaOnmyojiSlot,
  encodeTaShikigamiSlot,
} from './ta-long-mapping';
import { MsgPackExt, decodeMsgPack, encodeMsgPack } from './ta-msgpack';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';
import { deserializeJsonToMsgPack, serializeMsgPackForJson } from './ta-preserved-serde';
import { deflateZlib } from './zlib-deflate';
import { inflateZlib } from './zlib-inflate';

export { createVerifiedBaselineTaSample };

/** `#TA#` 解码输出结果。 */
export interface DecodedTaLongResult {
  /** 规范长码文本、明文长度、解析后的阵容文档及透传元数据。 */
  readonly normalizedCode: string;
  readonly rawByteLength: number;
  readonly document: LineupDocument;
  readonly preservedMeta: TaPreservedMeta;
}

/** `#TA#` 重编码输出结果。 */
export interface EncodedTaLongResult {
  /** 原生 `#TA#` 长码、明文字节数、压缩字节数及未写入 `#TA#` 的扩展字段清单。 */
  readonly code: string;
  readonly rawByteLength: number;
  readonly compressedByteLength: number;
  readonly unsupportedByTaFields: readonly string[];
}

/** 单次粘贴解析允许的阵容码原始文本最大字符长度（64 KiB）。 */
export const MAX_LINEUP_CODE_INPUT_CHARS = 65_536;

/** 从任意粘贴文本中提取规范 `#TA#` 长码片段。@param raw 原始输入。@returns 清洗后的 `#TA#` 码或 null。 */
export function extractTaLongCode(raw: string): string | null {
  if (raw.length > MAX_LINEUP_CODE_INPUT_CHARS) return null;
  const match = raw.match(/#TA#([A-Za-z0-9+/=_-]{20,})/);
  return match ? `#TA#${match[1]}` : null;
}

/** 解码官方离线 `#TA#` 长码为可编辑阵容文档，并完整保留未知顶层与槽位尾字段。@param raw 原始文本。@returns 解码结果。 */
export function decodeTaLongCode(raw: string): DecodedTaLongResult {
  if (raw.length > MAX_LINEUP_CODE_INPUT_CHARS) {
    throw new Error('阵容码文本超出最大长度限制（64 KB）');
  }
  const normalizedCode = extractTaLongCode(raw);
  if (!normalizedCode) throw new Error('未识别到有效的 #TA# 官方长码');
  const unpackedBytes = inflateZlib(base64ToBytes(normalizedCode.slice(4)));
  const root = decodeMsgPack(unpackedBytes);
  if (!(root instanceof Map)) throw new Error('#TA# 载荷顶层结构不是合法的 MessagePack Map');
  const rawSlots = root.get(2);
  if (!Array.isArray(rawSlots) || rawSlots.length < 1) {
    throw new Error('#TA# 载荷缺少出战槽位数组（键 2）');
  }
  const onmyojiDecoded = decodeTaOnmyojiSlot(rawSlots[0]);
  const slotTails: Array<readonly unknown[]> = [];
  const slots = [1, 2, 3, 4, 5].map((index) => {
    const decoded = decodeTaShikigamiSlot(rawSlots[index] ?? null, index);
    slotTails.push(decoded.tail.map(serializeMsgPackForJson));
    return decoded.slot;
  });
  const rawDesc = typeof root.get(3) === 'string' ? String(root.get(3)) : '';
  const description = Array.from(rawDesc)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 || code === 9 || code === 10 || code === 13;
    })
    .join('');
  const rawTitle = typeof root.get(4) === 'string' ? String(root.get(4)).trim() : '';
  const title = rawTitle || '导入的官方长码阵容';
  const extField = root.get(8);
  const extraTopEntries: Array<readonly [number, unknown]> = [];
  const knownTopKeys = new Set<MsgPackKey>([1, 2, 3, 4, 6, 8, 9]);
  for (const [key, value] of root.entries()) {
    if (typeof key === 'number' && !knownTopKeys.has(key)) {
      extraTopEntries.push([key, serializeMsgPackForJson(value)]);
    }
  }
  const preservedMeta: TaPreservedMeta = {
    version: typeof root.get(1) === 'number' ? Number(root.get(1)) : BASELINE_TA_META.version,
    sceneId: typeof root.get(6) === 'number' ? Number(root.get(6)) : BASELINE_TA_META.sceneId,
    extType: extField instanceof MsgPackExt ? extField.type : BASELINE_TA_META.extType,
    extBytesHex:
      extField instanceof MsgPackExt ? bytesToHex(extField.data) : BASELINE_TA_META.extBytesHex,
    revision: typeof root.get(9) === 'number' ? Number(root.get(9)) : BASELINE_TA_META.revision,
    extraTopEntries: extraTopEntries.length > 0 ? extraTopEntries : undefined,
    onmyojiTail: onmyojiDecoded.tail.map(serializeMsgPackForJson),
    slotTails,
  };
  const now = new Date().toISOString();
  const variantId = `ta-v-${Date.now().toString(36)}`;
  const variant: LineupVariant = {
    id: variantId,
    name: '官方长码配置',
    tag: '#TA# 导入',
    officialLongCode: normalizedCode,
    officialShortCode: '',
    preferredCopyTrack: 'long',
    onmyoji: onmyojiDecoded.onmyoji,
    slots,
    relations: [],
    flowSteps: [],
    taPreservedMeta: preservedMeta,
  };
  const document: LineupDocument = {
    id: `ta-doc-${Date.now().toString(36)}`,
    title,
    category: 'custom',
    difficulty: 3,
    author: '官方 #TA# 长码',
    summary: description,
    starred: false,
    createdAt: now,
    updatedAt: now,
    activeVariantId: variantId,
    variants: [variant],
  };
  return { normalizedCode, rawByteLength: unpackedBytes.length, document, preservedMeta };
}

/** 将阵容档位重编码为官方离线 `#TA#` 长码，优先透传已导入元数据，缺失时使用内置基线模板。@param doc 阵容文档。@param variantId 指定档位标识。@returns 编码结果与兼容提示。 */
export function encodeTaLongCode(doc: LineupDocument, variantId?: string): EncodedTaLongResult {
  const variant =
    doc.variants.find((item) => item.id === (variantId ?? doc.activeVariantId)) ?? doc.variants[0];
  if (!variant) throw new Error('阵容文档不包含任何可导出的配置档位');
  const meta = variant.taPreservedMeta;
  const root = new Map<MsgPackKey, MsgPackValue>();
  root.set(1, meta?.version ?? BASELINE_TA_META.version);
  const slotArray: MsgPackValue[] = [
    encodeTaOnmyojiSlot(variant.onmyoji, meta?.onmyojiTail?.map(deserializeJsonToMsgPack)),
    ...variant.slots
      .slice(0, 5)
      .map((slot, idx) =>
        encodeTaShikigamiSlot(slot, meta?.slotTails?.[idx]?.map(deserializeJsonToMsgPack)),
      ),
  ];
  while (slotArray.length < 6) slotArray.push(null);
  root.set(2, slotArray);
  root.set(3, doc.summary ?? '');
  root.set(4, doc.title.trim() || '崽记阵容');
  root.set(6, meta?.sceneId ?? BASELINE_TA_META.sceneId);
  root.set(
    8,
    new MsgPackExt(
      meta?.extType ?? BASELINE_TA_META.extType,
      hexToBytes(meta?.extBytesHex ?? BASELINE_TA_META.extBytesHex),
    ),
  );
  root.set(9, meta?.revision ?? BASELINE_TA_META.revision);
  if (meta?.extraTopEntries) {
    for (const [key, value] of meta.extraTopEntries) {
      if (!root.has(key)) root.set(key, deserializeJsonToMsgPack(value));
    }
  }
  const msgpackBytes = encodeMsgPack(root);
  const compressed = deflateZlib(msgpackBytes);
  return {
    code: `#TA#${bytesToBase64(compressed, false)}`,
    rawByteLength: msgpackBytes.length,
    compressedByteLength: compressed.length,
    unsupportedByTaFields: collectUnsupportedByTaFields(variant, doc.variants.length),
  };
}
