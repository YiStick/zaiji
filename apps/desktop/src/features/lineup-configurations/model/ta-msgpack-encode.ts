/**
 * @file 纯 TypeScript MessagePack 编码器及类型定义，保留整数键 Map 与 extType 扩展类型。
 */

/** MessagePack 扩展类型载荷（如 `#TA#` 顶层键 8 的 extType=42 12字节 ObjectId）。 */
export class MsgPackExt {
  /** 扩展类型标识（-128~127）与原始扩展字节。 */
  readonly type: number;
  readonly data: Uint8Array;

  /** 创建扩展对象。@param type 扩展类型编号。@param data 原始字节。 */
  constructor(type: number, data: Uint8Array) {
    this.type = type;
    this.data = data;
  }
}

/** MessagePack Map 允许的键类型。 */
export type MsgPackKey = number | string;

/** MessagePack 支持的任意编解码值类型。 */
export type MsgPackValue =
  | null
  | boolean
  | number
  | string
  | Uint8Array
  | MsgPackExt
  | MsgPackValue[]
  | Map<MsgPackKey, MsgPackValue>;

/** UTF-8 编码器单例。 */
const utf8Encoder = new TextEncoder();

/** 写入大端 16/32 位整数到字节数组。@param out 目标数组。@param value 整数。@param width 字节宽度。 */
function pushBigEndian(out: number[], value: number, width: 2 | 4): void {
  for (let shift = (width - 1) * 8; shift >= 0; shift -= 8) {
    out.push((value >>> shift) & 0xff);
  }
}

/** 编码单个数值（优先最小整型表示，小数走 float64）。@param out 输出数组。@param num 数值。 */
function writeNumber(out: number[], num: number): void {
  if (Number.isInteger(num) && Number.isSafeInteger(num)) {
    if (num >= 0 && num <= 0x7f) {
      out.push(num);
      return;
    }
    if (num < 0 && num >= -32) {
      out.push(num & 0xff);
      return;
    }
    if (num >= 0 && num <= 0xff) {
      out.push(0xcc, num);
      return;
    }
    if (num >= 0 && num <= 0xffff) {
      out.push(0xcd);
      pushBigEndian(out, num, 2);
      return;
    }
    if (num >= 0 && num <= 0xffffffff) {
      out.push(0xce);
      pushBigEndian(out, num, 4);
      return;
    }
    if (num >= -128 && num < 0) {
      out.push(0xd0, num & 0xff);
      return;
    }
    if (num >= -32768 && num < 0) {
      out.push(0xd1);
      pushBigEndian(out, num & 0xffff, 2);
      return;
    }
    if (num >= -2147483648 && num < 0) {
      out.push(0xd2);
      pushBigEndian(out, num >>> 0, 4);
      return;
    }
  }
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, num, false);
  out.push(0xcb, ...new Uint8Array(buf));
}

/** 编码扩展类型。@param out 输出数组。@param ext 扩展对象。 */
function writeExt(out: number[], ext: MsgPackExt): void {
  const len = ext.data.length;
  const typeByte = ext.type & 0xff;
  if (len === 1) out.push(0xd4, typeByte);
  else if (len === 2) out.push(0xd5, typeByte);
  else if (len === 4) out.push(0xd6, typeByte);
  else if (len === 8) out.push(0xd7, typeByte);
  else if (len === 16) out.push(0xd8, typeByte);
  else if (len <= 0xff) out.push(0xc7, len, typeByte);
  else if (len <= 0xffff) {
    out.push(0xc8);
    pushBigEndian(out, len, 2);
    out.push(typeByte);
  } else {
    out.push(0xc9);
    pushBigEndian(out, len, 4);
    out.push(typeByte);
  }
  for (let i = 0; i < len; i++) out.push(ext.data[i]);
}

/** 递归写入任意 MessagePack 值。@param out 输出数组。@param value 待编码值。 */
function writeValue(out: number[], value: MsgPackValue): void {
  if (value === null) {
    out.push(0xc0);
    return;
  }
  if (typeof value === 'boolean') {
    out.push(value ? 0xc3 : 0xc2);
    return;
  }
  if (typeof value === 'number') {
    writeNumber(out, value);
    return;
  }
  if (typeof value === 'string') {
    const encoded = utf8Encoder.encode(value);
    if (encoded.length <= 31) out.push(0xa0 | encoded.length);
    else if (encoded.length <= 0xff) out.push(0xd9, encoded.length);
    else if (encoded.length <= 0xffff) {
      out.push(0xda);
      pushBigEndian(out, encoded.length, 2);
    } else {
      out.push(0xdb);
      pushBigEndian(out, encoded.length, 4);
    }
    for (let i = 0; i < encoded.length; i++) out.push(encoded[i]);
    return;
  }
  if (value instanceof Uint8Array) {
    if (value.length <= 0xff) out.push(0xc4, value.length);
    else if (value.length <= 0xffff) {
      out.push(0xc5);
      pushBigEndian(out, value.length, 2);
    } else {
      out.push(0xc6);
      pushBigEndian(out, value.length, 4);
    }
    for (let i = 0; i < value.length; i++) out.push(value[i]);
    return;
  }
  if (value instanceof MsgPackExt) {
    writeExt(out, value);
    return;
  }
  if (Array.isArray(value)) {
    if (value.length <= 15) out.push(0x90 | value.length);
    else if (value.length <= 0xffff) {
      out.push(0xdc);
      pushBigEndian(out, value.length, 2);
    } else {
      out.push(0xdd);
      pushBigEndian(out, value.length, 4);
    }
    for (const item of value) writeValue(out, item);
    return;
  }
  if (value instanceof Map) {
    const size = value.size;
    if (size <= 15) out.push(0x80 | size);
    else if (size <= 0xffff) {
      out.push(0xde);
      pushBigEndian(out, size, 2);
    } else {
      out.push(0xdf);
      pushBigEndian(out, size, 4);
    }
    for (const [k, v] of value.entries()) {
      writeValue(out, k);
      writeValue(out, v);
    }
    return;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    );
    const size = entries.length;
    if (size <= 15) out.push(0x80 | size);
    else if (size <= 0xffff) {
      out.push(0xde);
      pushBigEndian(out, size, 2);
    } else {
      out.push(0xdf);
      pushBigEndian(out, size, 4);
    }
    for (const [k, v] of entries) {
      const key: MsgPackKey = /^-?\d+$/.test(k) ? Number(k) : k;
      writeValue(out, key);
      writeValue(out, v as MsgPackValue);
    }
    return;
  }
  out.push(0xc0);
}

/** 将结构化值编码为 MessagePack 二进制流。@param value 待编码值。@returns 二进制字节。 */
export function encodeMsgPack(value: MsgPackValue): Uint8Array {
  const out: number[] = [];
  writeValue(out, value);
  return new Uint8Array(out);
}
