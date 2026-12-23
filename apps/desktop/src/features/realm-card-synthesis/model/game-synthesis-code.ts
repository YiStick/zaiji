/** @file 解析玩家在游戏内分享的结界卡方案码，保留原顺序、槽位星级与卡种。 */
import type { RealmCardStar } from './synthesis-inventory';

/** 单个方案材料槽。 */
export interface GameSynthesisSlot {
  /** 游戏选择的唯一星级。 */
  readonly star: RealmCardStar;
  /** 勾选卡种的游戏编号，未知编号也保留。 */
  readonly types: readonly number[];
}

/** 一个玩家保存的游戏合成方案。 */
export interface GameSynthesisScheme {
  /** 游戏内的原名称。 */
  readonly name: string;
  /** 三个槽位依分享时的顺序展示。 */
  readonly slots: readonly [GameSynthesisSlot, GameSynthesisSlot, GameSynthesisSlot];
}

/** 从分享文本中提取的方案和必要原文。 */
interface DecodedSynthesisCode {
  /** 只保留方案及名称段，分享者和附带文案无需保存。 */
  readonly payload: string;
  /** 方案的原始排列顺序。 */
  readonly schemes: readonly GameSynthesisScheme[];
}

/** 限制误粘贴的大段文本；整套游戏分享码远小于此长度。 */
export const MAX_SYNTHESIS_CODE_LENGTH = 16384;
/** 每条记录两个星级头字节，后接三个等宽卡种掩码。 */
const HEADER_BYTES = 2;
const SLOT_COUNT = 3;
/** 公开码样本使用一至三字节的卡种掩码。 */
const MAX_MASK_BYTES = 3;

/** 读取游戏分享码。@param input 粘贴的完整码或带 ## 文案的分享文本。@returns 已校验方案。 */
export function decodeGameSynthesisCode(input: string): DecodedSynthesisCode {
  if (input.length > MAX_SYNTHESIS_CODE_LENGTH)
    throw new Error('方案码过长，请重新复制游戏分享码。');
  /** records 与 names 是 Base64 编码的槽位记录和 UTF-8 名称。 */
  const parts = input.split('##', 1)[0].replace(/\s+/g, '').split('|');
  if (parts.length < 2 || parts.length > 3) throw new Error('请粘贴游戏分享的完整结界卡方案码。');
  const [records, names] = parts;
  /** bytes 为原始记录，titles 的分隔顺序与记录一一对应。 */
  let bytes: Uint8Array;
  let titles: string[];
  try {
    bytes = decodeBase64(records);
    titles = new TextDecoder('utf-8', { fatal: true }).decode(decodeBase64(names)).split('&');
  } catch {
    throw new Error('方案码无法解析，请从游戏重新分享并完整复制。');
  }
  /** schemes 保留名称和顺序，cursor 指向下一条变长记录。 */
  const schemes: GameSynthesisScheme[] = [];
  let cursor = 0;
  while (cursor < bytes.length) {
    /** width 为单槽掩码的字节数，end 是完整记录的结束位置。 */
    const width = bytes[cursor] >>> 4;
    const end = cursor + HEADER_BYTES + SLOT_COUNT * width;
    if (width < 1 || width > MAX_MASK_BYTES || end > bytes.length) {
      throw new Error('方案码的槽位格式不完整或暂不支持。');
    }
    /** head 依次提供三个星级，随后按槽位分别解码卡种。 */
    const head = bytes[cursor + 1];
    const masks = cursor + HEADER_BYTES;
    const name = titles[schemes.length];
    if (name === undefined) throw new Error('方案名称数量与槽位记录不一致。');
    schemes.push({
      name,
      slots: [
        decodeSlot(bytes, masks, width, bytes[cursor] & 15),
        decodeSlot(bytes, masks + width, width, head >>> 4),
        decodeSlot(bytes, masks + 2 * width, width, head & 15),
      ],
    });
    cursor = end;
  }
  if (schemes.length !== titles.length) throw new Error('方案名称数量与槽位记录不一致。');
  return { payload: `${records}|${names}`, schemes };
}

/** 解码经过字符校验的分段。@param encoded 单个 Base64 字符串。@returns 分段字节。 */
function decodeBase64(encoded: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('非 Base64 方案分段');
  return Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
}

/** 读取一个槽位。@param bytes 记录字节。@param start 掩码起点。@param width 字节数。@param star 星级。@returns 槽位过滤条件。 */
function decodeSlot(
  bytes: Uint8Array,
  start: number,
  width: number,
  star: number,
): GameSynthesisSlot {
  if (!isRealmStar(star)) throw new Error('方案码包含无效的材料星级。');
  /** types 按游戏位索引记录所有已选卡种。 */
  const types: number[] = [];
  for (let type = 0; type < 8 * width; type += 1) {
    /** byte 对应该卡种所在的掩码字节，低位优先。 */
    const byte = bytes[start + Math.floor(type / 8)];
    if ((byte & (1 << (type % 8))) !== 0) types.push(type);
  }
  return { star, types };
}

/** 校验游戏星级。@param star 头字节中解析的整数。@returns 属于一至六星时为真。 */
function isRealmStar(star: number): star is RealmCardStar {
  return Number.isInteger(star) && star >= 1 && star <= 6;
}
