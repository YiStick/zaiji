/** @file 补齐 MsgPack 32 位大长度编码、账号多实例择优、公告 LBS 边界与 zlib 畸形流错误分支。 */
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { evaluateAccountHealth } from '../src/features/lineup-configurations/model/lineup-account-check';
import {
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';
import {
  encodeMsgPack,
  MsgPackExt,
} from '../src/features/lineup-configurations/model/ta-msgpack-encode';
import { inflateRaw, inflateZlib } from '../src/features/lineup-configurations/model/zlib-inflate';
import {
  extractLbsEvent,
  extractLbsEvents,
} from '../src/features/workbench/model/official-notice-lbs';

/** 按低位优先将位段打包成字节数组，用于构造 RFC 1951 边界测试流。 */
function packBits(fields: ReadonlyArray<readonly [number, number]>): Uint8Array {
  const bytes: number[] = [];
  let buf = 0;
  let len = 0;
  for (const [val, width] of fields) {
    buf |= val << len;
    len += width;
    while (len >= 8) {
      bytes.push(buf & 0xff);
      buf >>>= 8;
      len -= 8;
    }
  }
  if (len > 0) bytes.push(buf & 0xff);
  return new Uint8Array(bytes);
}

/** 将高位优先的哈夫曼码字转为低位优先位段列表。 */
function huffmanBits(code: number, width: number): Array<readonly [number, number]> {
  const out: Array<readonly [number, number]> = [];
  for (let shift = width - 1; shift >= 0; shift -= 1) {
    out.push([(code >>> shift) & 1, 1]);
  }
  return out;
}

describe('ta-msgpack-encode 32 位长度头与 lineup-account-check 多实例择优', () => {
  it('覆盖 ext32/str32/bin32/array32/map32 五类 32 位长度编码分支', () => {
    /** 65536 长度触发所有 0xffff 以上的 4 字节大端长度头分支。 */
    expect(encodeMsgPack(new MsgPackExt(7, new Uint8Array(65536)))[0]).toBe(0xc9);
    expect(encodeMsgPack('a'.repeat(65536))[0]).toBe(0xdb);
    expect(encodeMsgPack(new Uint8Array(65536))[0]).toBe(0xc6);
    expect(encodeMsgPack(new Array<number>(65536).fill(0))[0]).toBe(0xdd);
    const bigMap = new Map<number, number>();
    for (let i = 0; i < 65536; i += 1) bigMap.set(i, 0);
    expect(encodeMsgPack(bigMap)[0]).toBe(0xdf);
  });

  it('覆盖同 heroId 多实例按星级/等级/技能总和排序及空技能列表回退', () => {
    const slot = {
      ...createEmptyShikigamiSlot(1),
      heroId: 330,
      star: 6,
      skills: [5, 5, 5] as const,
    };
    const variant = {
      id: 'v1',
      name: '一档',
      tag: '',
      officialLongCode: '',
      officialShortCode: '',
      preferredCopyTrack: 'long' as const,
      onmyoji: createDefaultOnmyojiSlot(),
      slots: [
        slot,
        createEmptyShikigamiSlot(2),
        createEmptyShikigamiSlot(3),
        createEmptyShikigamiSlot(4),
        createEmptyShikigamiSlot(5),
      ],
      relations: [],
      flowSteps: [],
      taPreservedMeta: null,
    };
    const res = evaluateAccountHealth(variant, {
      name: '晴明',
      heroes: [
        { heroId: 330, star: 5, level: 35, skills: [] },
        { heroId: 330, star: 6, level: 38, skills: [{ id: 1, level: 1 }] },
        {
          heroId: 330,
          star: 6,
          level: 40,
          skills: [
            { id: 1, level: 1 },
            { id: 2, level: 1 },
            { id: 3, level: 1 },
          ],
        },
        {
          heroId: 330,
          star: 6,
          level: 40,
          skills: [
            { id: 1, level: 5 },
            { id: 2, level: 5 },
            { id: 3, level: 5 },
          ],
        },
      ],
    });
    expect(res.bySlotId[slot.id].status).toBe('ready');
    expect(res.bySlotId[slot.id].ownedSkills).toEqual([5, 5, 5]);
  });
});

describe('official-notice-lbs 与 zlib-inflate 边界分支', () => {
  it('覆盖单日日期、倒序日期回退、无地点强信号、空标题及数量上限截断', () => {
    const singleDay = extractLbsEvent(
      ['1. 现世鬼王活动', '※时间：11月26日', '※地点：上海国家会展中心'],
      '2026-11-26',
    );
    expect(singleDay?.start).toBe('2026-11-26');
    expect(singleDay?.end).toBeUndefined();

    const reversed = extractLbsEvent(
      ['2. 现世鬼王活动', '※时间：11月28日至11月20日', '※地点：上海国家会展中心'],
      '2026-11-26',
    );
    expect(reversed?.start).toBe('2026-11-28');
    expect(reversed?.end).toBeUndefined();

    const manySpots = Array.from({ length: 14 }, (_, i) => `测试展馆${i + 1}号`).join('、');
    const cappedLocs = extractLbsEvent(['3. LBS鬼王', `※地点：${manySpots}`], '2026-11-26');
    expect(cappedLocs?.locations).toHaveLength(12);

    expect(extractLbsEvent(['4. LBS鬼王活动预告'], '2026-11-26')).toBeNull();
    expect(extractLbsEvent(['5. 活动开启！', '※LBS地点：上海展馆'], '2026-11-26')).toBeNull();

    const paragraphs = Array.from({ length: 10 }, (_, i) => [
      `${i + 1}. LBS鬼王第${i + 1}站`,
      '※地点：上海国家会展中心',
    ]);
    expect(extractLbsEvents(paragraphs, '2026-11-26')).toHaveLength(8);
  });

  it('覆盖 zlib 提前结束、动态重复码缺前序、无效长度/距离符号、回溯越界及超 1MB 限制', () => {
    expect(() => inflateRaw(new Uint8Array([]))).toThrow('提前结束');

    /** 动态块首符号 16 触发缺前序码长异常。 */
    const badRepeat = packBits([
      [1, 1],
      [2, 2],
      [0, 5],
      [0, 5],
      [0, 4],
      [1, 3],
      [0, 3],
      [0, 3],
      [0, 3],
      [0, 1],
    ]);
    expect(() => inflateRaw(badRepeat)).toThrow('缺少前序码长');

    /** 固定块非法长度符号 286、非法距离符号 30、距离 1 回溯越界。 */
    const badLen = packBits([[1, 1], [1, 2], ...huffmanBits(0b11000110, 8)]);
    expect(() => inflateRaw(badLen)).toThrow('无效的压缩长度符号');

    const badDist = packBits([
      [1, 1],
      [1, 2],
      ...huffmanBits(0b0000001, 7),
      ...huffmanBits(0b11110, 5),
    ]);
    expect(() => inflateRaw(badDist)).toThrow('无效的压缩距离符号');

    const badBack = packBits([
      [1, 1],
      [1, 2],
      ...huffmanBits(0b0000001, 7),
      ...huffmanBits(0b00000, 5),
    ]);
    expect(() => inflateRaw(badBack)).toThrow('回溯距离越界');

    /** 超 1MB 安全体积限制。 */
    const huge = deflateSync(Buffer.alloc(1_048_577, 65));
    expect(() => inflateZlib(new Uint8Array(huge))).toThrow('超过安全体积限制');
  });
});
