/**
 * @file 纯 TypeScript MessagePack 解码器，完整支持整数键 Map 与 extType（含 ext=42），并统一导出编解码接口。
 */
import { MsgPackExt, encodeMsgPack } from './ta-msgpack-encode';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack-encode';

export { MsgPackExt, encodeMsgPack };
export type { MsgPackKey, MsgPackValue };

/** UTF-8 解码器单例。 */
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

/** 允许的最大容器嵌套深度，防止恶意深度嵌套载荷触发调用栈溢出。 */
const MAX_MSGPACK_DEPTH = 32;
/** 单包允许解码的最大 AST 节点总数，拦截高压缩比空容器放大阻塞主线程。 */
export const MAX_MSGPACK_NODES = 16_384;

/** 解码器内部游标状态。 */
interface DecodeState {
  /** 输入字节视图、DataView、当前字节偏移、嵌套深度与已分配节点计数。 */
  readonly bytes: Uint8Array;
  readonly view: DataView;
  offset: number;
  depth: number;
  nodes: number;
}

/** 确保剩余字节满足读取需求。@param state 解码状态。@param need 所需字节数。 */
function ensureBytes(state: DecodeState, need: number): void {
  if (state.offset + need > state.bytes.length) throw new Error('MessagePack 数据不完整或意外截断');
}

/** 读取指定长度的 UTF-8 字符串。@param state 解码状态。@param len 字节长度。@returns 字符串。 */
function readString(state: DecodeState, len: number): string {
  ensureBytes(state, len);
  const text = utf8Decoder.decode(state.bytes.subarray(state.offset, state.offset + len));
  state.offset += len;
  return text;
}

/** 读取指定长度的二进制块。@param state 解码状态。@param len 字节长度。@returns 字节副本。 */
function readBin(state: DecodeState, len: number): Uint8Array {
  ensureBytes(state, len);
  const copy = state.bytes.slice(state.offset, state.offset + len);
  state.offset += len;
  return copy;
}

/** 读取扩展类型数据。@param state 解码状态。@param len 载荷字节数。@returns MsgPackExt 对象。 */
function readExt(state: DecodeState, len: number): MsgPackExt {
  ensureBytes(state, 1 + len);
  const extType = state.view.getInt8(state.offset++);
  const data = state.bytes.slice(state.offset, state.offset + len);
  state.offset += len;
  return new MsgPackExt(extType, data);
}

/** 递归读取数组。@param state 解码状态。@param count 元素数量。@returns 数组。 */
function readArray(state: DecodeState, count: number): MsgPackValue[] {
  if (++state.depth > MAX_MSGPACK_DEPTH) throw new Error('MessagePack 嵌套深度超出安全上限');
  if (count > MAX_MSGPACK_NODES || state.nodes + count > MAX_MSGPACK_NODES) {
    throw new Error('MessagePack 节点总数超出安全上限');
  }
  const result: MsgPackValue[] = [];
  for (let i = 0; i < count; i++) result.push(readValue(state));
  state.depth--;
  return result;
}

/** 递归读取 Map（保留整数键与插入顺序）。@param state 解码状态。@param count 键值对数量。@returns Map 实例。 */
function readMap(state: DecodeState, count: number): Map<MsgPackKey, MsgPackValue> {
  if (++state.depth > MAX_MSGPACK_DEPTH) throw new Error('MessagePack 嵌套深度超出安全上限');
  if (count > MAX_MSGPACK_NODES || state.nodes + count * 2 > MAX_MSGPACK_NODES) {
    throw new Error('MessagePack 节点总数超出安全上限');
  }
  const map = new Map<MsgPackKey, MsgPackValue>();
  for (let i = 0; i < count; i++) {
    const rawKey = readValue(state);
    if (typeof rawKey !== 'number' && typeof rawKey !== 'string') {
      throw new Error('MessagePack Map 仅支持整数或字符串键');
    }
    map.set(rawKey, readValue(state));
  }
  state.depth--;
  return map;
}

/** 读取指定宽度的无符号大端整数。@param state 状态。@param width 字节宽度。@returns 整数。 */
function readUint(state: DecodeState, width: 1 | 2 | 4): number {
  ensureBytes(state, width);
  let value = 0;
  if (width === 1) value = state.bytes[state.offset];
  else if (width === 2) value = state.view.getUint16(state.offset);
  else value = state.view.getUint32(state.offset);
  state.offset += width;
  return value;
}

/** 读取单个 MessagePack 值。@param state 解码状态。@returns 解码结果。 */
function readValue(state: DecodeState): MsgPackValue {
  if (++state.nodes > MAX_MSGPACK_NODES) throw new Error('MessagePack 节点总数超出安全上限');
  ensureBytes(state, 1);
  const prefix = state.bytes[state.offset++];
  if (prefix <= 0x7f) return prefix;
  if (prefix >= 0xe0) return prefix - 256;
  if ((prefix & 0xe0) === 0xa0) return readString(state, prefix & 0x1f);
  if ((prefix & 0xf0) === 0x90) return readArray(state, prefix & 0x0f);
  if ((prefix & 0xf0) === 0x80) return readMap(state, prefix & 0x0f);
  return readTaggedValue(state, prefix);
}

/** 读取固定字节宽度的标量值并前移游标。 */
function readNum(state: DecodeState, len: number, read: (view: DataView, off: number) => number) {
  ensureBytes(state, len);
  const v = read(state.view, state.offset);
  state.offset += len;
  return v;
}

/** 读取非固定前缀的 MessagePack 标记值。@param state 解码状态。@param tag 首字节标记。@returns 解码结果。 */
function readTaggedValue(state: DecodeState, tag: number): MsgPackValue {
  switch (tag) {
    case 0xc0:
      return null;
    case 0xc2:
      return false;
    case 0xc3:
      return true;
    case 0xc4:
      return readBin(state, readUint(state, 1));
    case 0xc5:
      return readBin(state, readUint(state, 2));
    case 0xc6:
      return readBin(state, readUint(state, 4));
    case 0xc7:
      return readExt(state, readUint(state, 1));
    case 0xc8:
      return readExt(state, readUint(state, 2));
    case 0xc9:
      return readExt(state, readUint(state, 4));
    case 0xca:
      return readNum(state, 4, (v, o) => v.getFloat32(o));
    case 0xcb:
      return readNum(state, 8, (v, o) => v.getFloat64(o));
    case 0xcc:
      return readUint(state, 1);
    case 0xcd:
      return readUint(state, 2);
    case 0xce:
      return readUint(state, 4);
    case 0xcf:
      return readNum(state, 8, (v, o) => Number(v.getBigUint64(o)));
    case 0xd0:
      return readNum(state, 1, (v, o) => v.getInt8(o));
    case 0xd1:
      return readNum(state, 2, (v, o) => v.getInt16(o));
    case 0xd2:
      return readNum(state, 4, (v, o) => v.getInt32(o));
    case 0xd3:
      return readNum(state, 8, (v, o) => Number(v.getBigInt64(o)));
    case 0xd4:
      return readExt(state, 1);
    case 0xd5:
      return readExt(state, 2);
    case 0xd6:
      return readExt(state, 4);
    case 0xd7:
      return readExt(state, 8);
    case 0xd8:
      return readExt(state, 16);
    case 0xd9:
      return readString(state, readUint(state, 1));
    case 0xda:
      return readString(state, readUint(state, 2));
    case 0xdb:
      return readString(state, readUint(state, 4));
    case 0xdc:
      return readArray(state, readUint(state, 2));
    case 0xdd:
      return readArray(state, readUint(state, 4));
    case 0xde:
      return readMap(state, readUint(state, 2));
    case 0xdf:
      return readMap(state, readUint(state, 4));
    default:
      throw new Error(`不支持的 MessagePack 标记: 0x${tag.toString(16)}`);
  }
}

/** 将 MessagePack 二进制流解码为结构化值。@param bytes 原始字节。@returns 解码结果。 */
export function decodeMsgPack(bytes: Uint8Array): MsgPackValue {
  const state: DecodeState = {
    bytes,
    view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    offset: 0,
    depth: 0,
    nodes: 0,
  };
  const value = readValue(state);
  if (state.offset !== bytes.length) {
    throw new Error(`MessagePack 尾部残留 ${bytes.length - state.offset} 字节`);
  }
  return value;
}
