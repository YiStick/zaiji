/**
 * @file 游戏官方阵容码解析与生成入口：仅支持 `#TA#` 官方离线长码（含二维码明文）与 `|TA|`/`|TACB|` 官方短码。
 */
import type { LineupDocument } from './lineup-types';
import {
  MAX_LINEUP_CODE_INPUT_CHARS,
  decodeTaLongCode,
  encodeTaLongCode,
  extractTaLongCode,
} from './ta-long-codec';
import type { DecodedTaLongResult, EncodedTaLongResult } from './ta-long-codec';

export { decodeTaLongCode, encodeTaLongCode };
export type { DecodedTaLongResult, EncodedTaLongResult };

/** 识别出的阵容码协议类别。 */
export type LineupCodeKind = 'ta-long' | 'ta-short' | 'empty' | 'unknown';

/** 推荐库或本地库反查命中结果。 */
export interface ShortCodeCatalogMatch {
  /** 标识、标题、规范官方短码、成员原文、备注与来源。 */
  readonly id: string;
  readonly title: string;
  readonly schemeCode: string;
  readonly composition?: string;
  readonly notes?: string;
  readonly source: 'recommendation' | 'local';
  /** 命中本地阵容库时附带原文档。 */
  readonly localDocument?: LineupDocument;
}

/** 统一解析的可选反查索引。 */
export interface ParseLineupCodeOptions {
  /** 推荐库条目列表。 */
  readonly recommendations?: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly schemeCode: string;
    readonly composition?: string;
    readonly notes?: string;
  }>;
  /** 本地阵容库文档列表。 */
  readonly localDocuments?: readonly LineupDocument[];
}

/** 统一官方阵容码解析结果联合类型。 */
export type ParsedLineupCode =
  | {
      readonly ok: true;
      readonly kind: 'ta-long';
      readonly normalizedCode: string;
      readonly document: LineupDocument;
      readonly taDetail: DecodedTaLongResult;
    }
  | {
      readonly ok: true;
      readonly kind: 'ta-short';
      readonly normalizedCode: string;
      readonly matched: ShortCodeCatalogMatch | null;
      readonly cloudShortCodeNotice: string;
    }
  | {
      readonly ok: false;
      readonly kind: 'empty' | 'unknown' | 'ta-long';
      readonly error: string;
    };

/** 清洗并提取官方短码（支持 `|TA|32位hex` 与 `|TACB|数字_24位hex`，自动过滤空格/全角冒号/换行等杂字符）。@param raw 原始粘贴内容。@returns 规范短码或 null。 */
export function cleanOfficialShortCode(raw: string): string | null {
  const normalized = raw
    .replaceAll('｜', '|')
    .replaceAll('：', ':')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  const taMatch = normalized.match(/\|TA\|([0-9a-fA-F]{32})/);
  if (taMatch) return `|TA|${taMatch[1].toLowerCase()}`;
  const tacbMatch = normalized.match(/\|TACB\|(\d+_[0-9a-fA-F]{24})/);
  if (tacbMatch) return `|TACB|${tacbMatch[1].toLowerCase()}`;
  return null;
}

/** 检测输入文本属于哪一类官方阵容码。@param raw 原始输入。@returns 识别类型。 */
export function detectLineupCodeKind(raw: string): LineupCodeKind {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  if (extractTaLongCode(trimmed)) return 'ta-long';
  if (cleanOfficialShortCode(trimmed)) return 'ta-short';
  return 'unknown';
}

/** 在推荐库与本地库中反查官方短码。@param shortCode 规范短码。@param options 索引选项。@returns 命中记录或 null。 */
function lookupOfficialShortCode(
  shortCode: string,
  options?: ParseLineupCodeOptions,
): ShortCodeCatalogMatch | null {
  for (const doc of options?.localDocuments ?? []) {
    const hit = doc.variants.some(
      (variant) => cleanOfficialShortCode(variant.officialShortCode) === shortCode,
    );
    if (hit) {
      return {
        id: doc.id,
        title: doc.title,
        schemeCode: shortCode,
        notes: doc.summary,
        source: 'local',
        localDocument: doc,
      };
    }
  }
  for (const rec of options?.recommendations ?? []) {
    if (cleanOfficialShortCode(rec.schemeCode) === shortCode) {
      return {
        id: rec.id,
        title: rec.title,
        schemeCode: shortCode,
        composition: rec.composition,
        notes: rec.notes,
        source: 'recommendation',
      };
    }
  }
  return null;
}

/** 统一解析入口：自动识别游戏官方 `#TA#` 长码与 `|TA|`/`|TACB|` 短码，非官方或畸形输入返回结构化错误而不崩溃。@param raw 原始输入。@param options 反查选项。@returns 结构化解析结果。 */
export function parseLineupCode(raw: string, options?: ParseLineupCodeOptions): ParsedLineupCode {
  if (raw.length > MAX_LINEUP_CODE_INPUT_CHARS) {
    return {
      ok: false,
      kind: 'unknown',
      error: '粘贴内容过长（上限 64 KB），请检查是否为有效的游戏阵容码',
    };
  }
  const kind = detectLineupCodeKind(raw);
  if (kind === 'empty') {
    return {
      ok: false,
      kind: 'empty',
      error: '请上传游戏阵容二维码图片，或粘贴游戏文字码（如 |TA|...）',
    };
  }
  if (kind === 'ta-long') {
    try {
      const taDetail = decodeTaLongCode(raw);
      return {
        ok: true,
        kind: 'ta-long',
        normalizedCode: taDetail.normalizedCode,
        document: taDetail.document,
        taDetail,
      };
    } catch (error) {
      return {
        ok: false,
        kind: 'ta-long',
        error:
          error instanceof Error
            ? `官方 #TA# 长码解析失败：${error.message}`
            : '官方 #TA# 长码解析失败',
      };
    }
  }
  if (kind === 'ta-short') {
    const normalizedCode = cleanOfficialShortCode(raw)!;
    const matched = lookupOfficialShortCode(normalizedCode, options);
    const cloudShortCodeNotice = matched
      ? `已匹配${matched.source === 'local' ? '本地阵容库' : '内置阵容推荐库'}「${matched.title}」。注意：|TA| 为网易云端索引码，不含离线御魂数值。`
      : '已识别并清洗游戏文字码，当前本地库与内置推荐库未收录该码。|TA| 为网易云端索引码，离线工具无法直接反解其式神与御魂配置；可复制纯码回游戏导入，或在游戏内保存阵容二维码图片上传至此离线解析。';
    return { ok: true, kind: 'ta-short', normalizedCode, matched, cloudShortCodeNotice };
  }
  return {
    ok: false,
    kind: 'unknown',
    error: '无法识别该内容，请上传游戏官方阵容二维码图片，或粘贴 |TA|... 游戏文字码',
  };
}
