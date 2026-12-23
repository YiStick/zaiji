/** @file 补齐 ta-msgpack、lineup-code、ta-soul-mapping、qr-preprocess、lineup-speed-order 与 lineup-skill-meta 边缘分支。 */
import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { createBuiltinLineupDocuments } from '../src/features/lineup-configurations/data/lineup-builtins';
import {
  detectLineupCodeKind,
  parseLineupCode,
} from '../src/features/lineup-configurations/model/lineup-code';
import { createEmptyShikigamiSlot } from '../src/features/lineup-configurations/model/lineup-constants';
import {
  normalizeHeroSkillLevels,
  resolveHeroSkillSlots,
} from '../src/features/lineup-configurations/model/lineup-skill-meta';
import {
  computeSpeedOrder,
  slotDisplayName,
} from '../src/features/lineup-configurations/model/lineup-speed-order';
import { decodeMsgPack } from '../src/features/lineup-configurations/model/ta-msgpack';
import { decodeTaSoulConfig } from '../src/features/lineup-configurations/model/ta-soul-mapping';
import { decodeQrFromRgba } from '../src/features/lineup-configurations/utils/lineup-qr';
import {
  detectQrDarkBounds,
  resampleRegionWithPad,
} from '../src/features/lineup-configurations/utils/qr-preprocess';

/** 推断技能条目入参类型，避免引用未导出的内部接口。 */
type SkillSlotInput = NonNullable<Parameters<typeof resolveHeroSkillSlots>[2]>[number];

describe('b95 ta-msgpack 32 位长度分支', () => {
  it('覆盖 bin32(0xc6)、ext32(0xc9)、str32(0xdb)、array32(0xdd)、map32(0xdf)', () => {
    expect(decodeMsgPack(new Uint8Array([0xc6, 0, 0, 0, 2, 0xaa, 0xbb]))).toEqual(
      new Uint8Array([0xaa, 0xbb]),
    );
    expect(decodeMsgPack(new Uint8Array([0xc9, 0, 0, 0, 1, 0x07, 0x42]))).toEqual(
      expect.objectContaining({ type: 7, data: new Uint8Array([0x42]) }),
    );
    expect(decodeMsgPack(new Uint8Array([0xdb, 0, 0, 0, 2, 0x68, 0x69]))).toBe('hi');
    expect(decodeMsgPack(new Uint8Array([0xdd, 0, 0, 0, 1, 0xc3]))).toEqual([true]);
    expect(decodeMsgPack(new Uint8Array([0xdf, 0, 0, 0, 1, 0xa1, 0x61, 0x01]))).toEqual(
      new Map([['a', 1]]),
    );
  });
});

describe('b95 lineup-code、ta-soul v5 与 qr 预处理分支', () => {
  it('覆盖本地短码命中、非官方 ZJ1/JSON 拒绝、v5 3元套装与位置式上下限及二维码预处理', () => {
    const doc = createBuiltinLineupDocuments()[0];
    const shortCode = '|TA|ca2a4e7eef2000160591a6f556778122';
    const localDoc = {
      ...doc,
      variants: [{ ...doc.variants[0], officialShortCode: shortCode }],
    };
    const localHit = parseLineupCode(shortCode, { localDocuments: [localDoc] });
    expect(localHit.ok && localHit.kind === 'ta-short' && localHit.matched?.source).toBe('local');
    expect(localHit.ok && localHit.kind === 'ta-short' && localHit.cloudShortCodeNotice).toContain(
      '本地阵容库',
    );

    expect(detectLineupCodeKind('ZJ1:eJxLSS0uUQAA')).toBe('unknown');
    const zjRejected = parseLineupCode('ZJ1:eJxLSS0uUQAA');
    expect(!zjRejected.ok && zjRejected.kind === 'unknown').toBe(true);
    const jsonRejected = parseLineupCode('{"id":"a","title":"b","variants":[{}]}');
    expect(!jsonRejected.ok && jsonRejected.kind === 'unknown').toBe(true);

    /** v5 实证 3 元套装与 9 位位置式上下限：3 组套装、纯散件、主套+散件、仅副套与暴击/速度边界。 */
    const v5Full = decodeTaSoulConfig([
      1,
      1,
      1,
      [],
      [[55], [52], [31]],
      [0, [100, 213], 0, 0, 0, 0, [112, 128], 0, 0],
      [[0], [0], [1, 2]],
    ]);
    expect(v5Full.pattern).toBe('2+2+2');
    expect(v5Full.thirdSetId).toBe('300031');
    expect(v5Full.bounds).toEqual([
      { stat: 'crit', min: 100, max: 213 },
      { stat: 'speed', min: 112, max: 128 },
    ]);
    const v5Broken = decodeTaSoulConfig([1, 1, 6, [], [0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], []]);
    expect(v5Broken.pattern).toBe('broken');
    expect(v5Broken.twoPieceEffect).toBeNull();
    const v5MainOnly = decodeTaSoulConfig([1, 1, 4, [], [[90], 0, 0], [], []]);
    expect(v5MainOnly.pattern).toBe('4+2');
    expect(v5MainOnly.mainSetId).toBe('300090');
    const v5BossOnly = decodeTaSoulConfig([1, 1, 1, [], [0, [52], 0], [], []]);
    expect(v5BossOnly.pattern).toBe('boss2');

    /** 二维码预处理：空尺寸、直接解码、深框裁切正方重采样解码与无码回退。 */
    expect(decodeQrFromRgba(new Uint8ClampedArray(0), 0, 0)).toBeNull();
    expect(
      detectQrDarkBounds({ data: new Uint8ClampedArray(20 * 20 * 4), width: 20, height: 20 }),
    ).toBeNull();
    const qr = qrcode(0, 'L');
    qr.addData('|TA|ca2a4e7eef2000160591a6f556778122');
    qr.make();
    const mods = qr.getModuleCount();
    const cleanSize = (mods + 4) * 3;
    const clean = new Uint8ClampedArray(cleanSize * cleanSize * 4).fill(255);
    for (let r = 0; r < mods; r++) {
      for (let c = 0; c < mods; c++) {
        if (!qr.isDark(r, c)) continue;
        for (let py = 0; py < 3; py++) {
          for (let px = 0; px < 3; px++) {
            const idx = (((r + 2) * 3 + py) * cleanSize + ((c + 2) * 3 + px)) * 4;
            clean[idx] = clean[idx + 1] = clean[idx + 2] = 0;
          }
        }
      }
    }
    expect(decodeQrFromRgba(clean, cleanSize, cleanSize)).toBe(
      '|TA|ca2a4e7eef2000160591a6f556778122',
    );
    const framed = new Uint8ClampedArray(80 * 80 * 4);
    for (let y = 10; y < 70; y++) {
      for (let x = 10; x < 70; x++) {
        const i = (y * 80 + x) * 4;
        const dark = x >= 20 && x <= 60 && y >= 20 && y <= 60 && (x + y) % 7 === 0;
        framed[i] = framed[i + 1] = framed[i + 2] = dark ? 10 : 250;
        framed[i + 3] = 255;
      }
    }
    const bounds = detectQrDarkBounds({ data: framed, width: 80, height: 80 });
    expect(bounds).not.toBeNull();
    expect(
      resampleRegionWithPad({ data: framed, width: 80, height: 80 }, bounds!, 64, 64, 8).width,
    ).toBe(80);
    expect(decodeQrFromRgba(framed, 80, 80)).toBeNull();
  });
});

describe('b95 lineup-speed-order 与 lineup-skill-meta 分支', () => {
  it('覆盖空槽展示名、未知式神与阴阳师回退、NaN 速度与仅上界速度排序', () => {
    const emptySlot = createEmptyShikigamiSlot(2);
    expect(slotDisplayName(emptySlot, 1)).toBe('槽位 2');
    expect(slotDisplayName({ ...emptySlot, heroId: 999999 }, 0)).toBe('式神 #999999');

    const baseDoc = createBuiltinLineupDocuments()[0];
    const variant = {
      ...baseDoc.variants[0],
      onmyoji: { ...baseDoc.variants[0].onmyoji, roleId: 9999, speed: Number.NaN },
      slots: [
        {
          ...emptySlot,
          id: 'max-only',
          heroId: 999999,
          soul: { ...emptySlot.soul, bounds: [{ stat: 'speed' as const, min: null, max: 120 }] },
        },
      ],
    };
    const order = computeSpeedOrder(variant);
    expect(order[0].label).toBe('阴阳师');
    expect(order[0].minSpeed).toBe(128);
    expect(order[1].sortSpeed).toBe(120);
  });

  it('覆盖技能最高等级异常回退、缺省技能名称与缺失等级补 1', () => {
    const fakeSkill = {
      id: 'sk-1',
      name: undefined,
      detail: {
        name: undefined,
        type: '主动',
        levels: [{ level: 0, desc: '异常0级' }],
      },
    } as unknown as SkillSlotInput;
    const slots = resolveHeroSkillSlots(311, true, [fakeSkill]);
    expect(slots[0].name).toBe('技能 1');
    expect(slots[0].maxLevel).toBe(5);
    expect(normalizeHeroSkillLevels([], slots)).toEqual([1]);
  });
});
