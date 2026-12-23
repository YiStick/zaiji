/**
 * @file 提供内置合法 `#TA#` 基线元数据与实证结构演示长码生成函数。
 */
import { bytesToBase64 } from './ta-base64';
import { MsgPackExt, encodeMsgPack } from './ta-msgpack';
import type { MsgPackKey, MsgPackValue } from './ta-msgpack';
import { deflateZlib } from './zlib-deflate';

/** 内置合法 `#TA#` 基线元信息，源自已实测解包的游戏模板结构（顶层键 1/6/8/9）。 */
export const BASELINE_TA_META = {
  version: 3,
  sceneId: 10020200,
  extType: 42,
  extBytesHex: '5abaf898d6dd766824b8504d',
  revision: 10025,
} as const;

/** 将字节数组转为小写十六进制字符串。@param bytes 字节数组。@returns 十六进制文本。 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 将十六进制字符串转为字节数组。@param hex 十六进制文本。@returns 字节数组。 */
export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

/** 构造一条基线演示式神槽位。@param heroId 式神编号。@param star 星级。@param level 等级。@param skills 三技能等级。@param suitShort 御魂短编号。@returns 原生 10 元数组。 */
function baselineHeroSlot(
  heroId: number,
  star: number,
  level: number,
  skills: readonly [number, number, number],
  suitShort: number,
): MsgPackValue[] {
  return [
    heroId,
    star,
    level,
    1,
    [skills[0], skills[1], skills[2]],
    [1, 1, 1, [], [[suitShort], 0], null, [[0], [0], [1, 2]]],
    null,
    null,
    null,
    null,
  ];
}

/** 构造与研究报告实证样本结构（219B MsgPack）完全一致的基线 `#TA#` 演示长码。@returns 合法 `#TA#` 长码。 */
export function createVerifiedBaselineTaSample(): string {
  const slots: MsgPackValue[] = [
    [
      10,
      2,
      60,
      0,
      [
        [4, 5],
        [11, 5],
      ],
      null,
      null,
    ],
    baselineHeroSlot(233, 2, 12, [2, 1, 1], 75),
    baselineHeroSlot(268, 4, 30, [5, 3, 5], 76),
    baselineHeroSlot(324, 5, 35, [5, 5, 5], 49),
    baselineHeroSlot(356, 6, 40, [5, 5, 5], 31),
    baselineHeroSlot(383, 6, 40, [5, 5, 5], 29),
  ];
  const root = new Map<MsgPackKey, MsgPackValue>([
    [1, BASELINE_TA_META.version],
    [2, slots],
    [3, ''],
    [4, '测试'],
    [6, BASELINE_TA_META.sceneId],
    [8, new MsgPackExt(BASELINE_TA_META.extType, hexToBytes(BASELINE_TA_META.extBytesHex))],
    [9, BASELINE_TA_META.revision],
  ]);
  return `#TA#${bytesToBase64(deflateZlib(encodeMsgPack(root)), false)}`;
}
