/**
 * @file 为「阵容推荐 → 配置详情」解析可用的官方离线 `#TA#` 二维码长码，不编造纯 `|TA|` 未知配装。
 */
import { getLineupLoadout } from '../lineup-recommendations/catalog';
import type { LineupRecommendation } from '../lineup-recommendations/catalog';
import { convertRecommendationToLineupDocument } from './model/lineup-bridge-recommendation';
import { encodeTaLongCode, extractTaLongCode } from './model/ta-long-codec';

/** 推荐阵容官方离线 `#TA#` 长码来源：builtin=内置原稿长码，generated=核实配装现场编码。 */
export type RecommendationQrCodeSource = 'builtin' | 'generated';

/** 推荐阵容官方离线 `#TA#` 长码解析结果。 */
export interface RecommendationQrCodeResult {
  /** 可直接编码成游戏可扫二维码或导入的规范 `#TA#` 长码。 */
  readonly taLongCode: string;
  /** 长码来源标识。 */
  readonly source: RecommendationQrCodeSource;
}

/**
 * 解析推荐阵容对应的官方离线 `#TA#` 长码。
 * 优先级：内置原稿 `#TA#` 长码 `'builtin'` > 核实配装现场编码 `'generated'` > 无配装返回 null。
 * @param entry 推荐阵容条目。
 * @returns 可用 `#TA#` 长码与来源；无核实配装时返回 null。
 */
export function resolveRecommendationQrLongCode(
  entry: LineupRecommendation,
): RecommendationQrCodeResult | null {
  const loadout = getLineupLoadout(entry.id);
  if (!loadout) return null;

  /** 1. 直接复用内置配装分片携带的官方原稿 `#TA#` 长码，无需二次编码。 */
  const builtinCode = loadout.taLongCode ? extractTaLongCode(loadout.taLongCode) : null;
  if (builtinCode) return { taLongCode: builtinCode, source: 'builtin' };

  /** 2. 仅有手工核实配装但无原始 `#TA#` 时，转换为可编辑文档并重编码为合法 `#TA#` 长码。 */
  const doc = convertRecommendationToLineupDocument(entry);
  const variant = doc.variants[0];
  if (!variant || !variant.slots.some((slot) => slot.heroId !== null)) return null;

  try {
    const encoded = encodeTaLongCode(doc, variant.id);
    return { taLongCode: encoded.code, source: 'generated' };
  } catch {
    return null;
  }
}
