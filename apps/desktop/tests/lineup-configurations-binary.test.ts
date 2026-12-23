/**
 * @file 验证纯 TypeScript MessagePack 编解码器与 RFC 1950/1951 zlib 压缩解压全类型覆盖与异常校验。
 */
import { deflateRawSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  MsgPackExt,
  decodeMsgPack,
  encodeMsgPack,
} from '../src/features/lineup-configurations/model/ta-msgpack';
import type { MsgPackValue } from '../src/features/lineup-configurations/model/ta-msgpack';
import { deflateZlib } from '../src/features/lineup-configurations/model/zlib-deflate';
import {
  adler32,
  inflateRaw,
  inflateZlib,
} from '../src/features/lineup-configurations/model/zlib-inflate';

describe('MessagePack 全类型编解码与错误边界', () => {
  it('往返编码解码全部整型、浮点、字符串、二进制、扩展、数组与 Map 分支', () => {
    const largeMap = new Map<number | string, MsgPackValue>();
    for (let i = 0; i < 20; i++) largeMap.set(`k${i}`, i);
    const payload: MsgPackValue = new Map<number | string, MsgPackValue>([
      [1, null],
      [2, true],
      [3, false],
      [4, [0, 127, -1, -32, 200, 40000, 100000, -100, -10000, -100000, 3.14159]],
      [5, ['短', 'a'.repeat(40), 'b'.repeat(300)]],
      [6, [new Uint8Array([1, 2, 3]), new Uint8Array(300).fill(7)]],
      [
        7,
        [
          new MsgPackExt(1, new Uint8Array(1)),
          new MsgPackExt(2, new Uint8Array(2)),
          new MsgPackExt(3, new Uint8Array(4)),
          new MsgPackExt(4, new Uint8Array(8)),
          new MsgPackExt(5, new Uint8Array(16)),
          new MsgPackExt(42, new Uint8Array(12).fill(9)),
          new MsgPackExt(43, new Uint8Array(260).fill(5)),
        ],
      ],
      [8, Array.from({ length: 20 }, (_, idx) => idx)],
      [9, largeMap],
    ]);

    const encoded = encodeMsgPack(payload);
    const decoded = decodeMsgPack(encoded) as Map<number | string, MsgPackValue>;
    expect(decoded.get(1)).toBeNull();
    expect(decoded.get(2)).toBe(true);
    expect(decoded.get(3)).toBe(false);
    expect(decoded.get(4)).toEqual([
      0, 127, -1, -32, 200, 40000, 100000, -100, -10000, -100000, 3.14159,
    ]);
    expect((decoded.get(5) as string[])[2]).toHaveLength(300);
    expect((decoded.get(6) as Uint8Array[])[1]).toHaveLength(300);
    expect((decoded.get(7) as MsgPackExt[])[5].type).toBe(42);
    expect((decoded.get(7) as MsgPackExt[])[6].data).toHaveLength(260);
    expect(decoded.get(8)).toHaveLength(20);
    expect((decoded.get(9) as Map<number | string, MsgPackValue>).size).toBe(20);
  });

  it('正确解码 float32、uint64、int64 并拒绝畸形与尾部残留数据', () => {
    const f32 = new Uint8Array([0xca, 0x3f, 0xc0, 0x00, 0x00]);
    expect(decodeMsgPack(f32)).toBe(1.5);
    const u64 = new Uint8Array([0xcf, 0, 0, 0, 0, 0, 0, 0x01, 0x00]);
    expect(decodeMsgPack(u64)).toBe(256);
    const i64 = new Uint8Array([0xd3, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    expect(decodeMsgPack(i64)).toBe(-1);

    expect(() => decodeMsgPack(new Uint8Array([]))).toThrow(/不完整|截断/);
    expect(() => decodeMsgPack(new Uint8Array([0x01, 0x02]))).toThrow(/尾部残留/);
    expect(() => decodeMsgPack(new Uint8Array([0xc1]))).toThrow(/不支持/);
    expect(() => decodeMsgPack(new Uint8Array([0x81, 0xc3, 0x01]))).toThrow(/仅支持整数或字符串键/);
  });
});

describe('纯 TypeScript zlib 压缩与解压（存储块/固定/动态哈夫曼与校验）', () => {
  it('能正确解压 Node zlib 生成的存储块、固定哈夫曼与动态哈夫曼流', () => {
    const rawText = new TextEncoder().encode(
      '阴阳师阵容码测试数据-'.repeat(120) + '结尾1234567890',
    );
    const stored = new Uint8Array(deflateSync(rawText, { level: 0 }));
    const dynamic = new Uint8Array(deflateSync(rawText, { level: 9 }));
    const shortRaw = new TextEncoder().encode('hello yys lineup!');
    const fixedRaw = new Uint8Array(deflateRawSync(shortRaw, { level: 1 }));

    expect(inflateZlib(stored)).toEqual(rawText);
    expect(inflateZlib(dynamic)).toEqual(rawText);
    expect(inflateRaw(fixedRaw)).toEqual(shortRaw);
    expect(inflateZlib(deflateZlib(rawText))).toEqual(rawText);
    expect(adler32(rawText)).toBeGreaterThan(0);
  });

  it('拒绝非法 zlib 头、预设字典、错误校验和与畸形 deflate 块', () => {
    expect(() => inflateZlib(new Uint8Array([0x78, 0x9c]))).toThrow(/长度不足/);
    expect(() => inflateZlib(new Uint8Array([0x00, 0x00, 0, 0, 0, 0]))).toThrow(/头部校验/);
    expect(() => inflateZlib(new Uint8Array([0x78, 0xbb, 0, 0, 0, 0]))).toThrow(/预设字典/);

    const valid = deflateZlib(new Uint8Array([1, 2, 3, 4]));
    const corrupted = valid.slice();
    corrupted[corrupted.length - 1] ^= 0xff;
    expect(() => inflateZlib(corrupted)).toThrow(/Adler-32/);

    expect(() => inflateRaw(new Uint8Array([0x07]))).toThrow(/保留的无效压缩块/);
    expect(() => inflateRaw(new Uint8Array([0x01, 0x01, 0x00, 0x00, 0x00]))).toThrow(/校验失败/);
    expect(() => inflateRaw(new Uint8Array([0x01, 0x01]))).toThrow(/长度头不完整/);
  });
});
