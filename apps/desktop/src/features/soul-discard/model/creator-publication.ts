/** @file 按近 180 天滑动时效窗口与作者声明的练度检查配套完整性，超时效或缺码整组不上架。 */
import type { CreatorCaptureSource, CreatorPlatform, CreatorScheme } from './discard-types';

/** 一组经人工核对的同作者配套方案，练度必须覆盖作者本次公开的全部档位。 */
interface CreatorCollection {
  /** author 为原作者名；tiers 为本组声明的练度；entries 是待验证原始资料。 */
  readonly author: string;
  readonly tiers: readonly CreatorScheme['tier'][];
  readonly entries: readonly unknown[];
}

/** 180 天滑动时效校验配置。 */
export interface CreatorPublishOptions {
  /** 允许的最大距今天数，默认 180 天（近半年）。 */
  readonly maxAgeDays?: number;
  /** 用于计算窗口的基准日期（`YYYY-MM-DD`），便于测试传入固定日期。 */
  readonly nowDate?: string;
}

/** 默认滑动窗口天数与默认核对基准日。 */
export const DEFAULT_CREATOR_MAX_AGE_DAYS = 180;
export const DEFAULT_CREATOR_REFERENCE_DATE = '2026-11-27';

const strings = [
  'id',
  'author',
  'version',
  'recommendation',
  'scope',
  'note',
  'source',
  'sourceImage',
  'image',
  'payload',
  'sourceImageSha256',
] as const;
const tiers: readonly string[] = ['通用', '新手', '中练度', '中高练度', '高练度'];
const captureSources: readonly CreatorCaptureSource[] = ['image', 'video-frame', 'pinned-comment'];
const platforms: readonly CreatorPlatform[] = ['bilibili', 'weibo', 'douyin', 'xiaohongshu'];

/** 计算两个 `YYYY-MM-DD` 日期的天数差（`later - earlier`）。@param earlier 较早日期。@param later 较晚日期。@returns 天数差或 NaN。 */
export function daysBetweenIsoDates(earlier: string, later: string): number {
  const t1 = Date.parse(`${earlier}T00:00:00Z`);
  const t2 = Date.parse(`${later}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return Number.NaN;
  return Math.round((t2 - t1) / 86_400_000);
}

/** 校验 `YYYY-MM-DD` 是否为真实存在日期。@param date 日期字符串。@returns 是否有效。 */
function isValidIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date;
}

/** 检查单份资料是否满足字段完整性与近 180 天滑动窗口约束。@param value 原始条目。@param nowDate 基准日。@param maxAgeDays 最大天数。@returns 是否可上架。 */
function isPublishable(
  value: unknown,
  nowDate: string,
  maxAgeDays: number,
): value is CreatorScheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  if (strings.some((key) => typeof entry[key] !== 'string' || !entry[key].trim())) return false;
  if (entry.kind !== 'discard' && entry.kind !== 'enhance') return false;
  if (typeof entry.tier !== 'string' || !tiers.includes(entry.tier)) return false;
  if (typeof entry.published !== 'string' || typeof entry.checked !== 'string') return false;
  if (!isValidIsoDate(entry.published) || !isValidIsoDate(entry.checked)) return false;
  if (entry.checked < entry.published) return false;
  const ageDays = daysBetweenIsoDates(entry.published, nowDate);
  if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays > maxAgeDays) return false;
  if (
    entry.captureSource !== undefined &&
    (typeof entry.captureSource !== 'string' ||
      !captureSources.includes(entry.captureSource as CreatorCaptureSource))
  )
    return false;
  if (
    entry.platform !== undefined &&
    (typeof entry.platform !== 'string' || !platforms.includes(entry.platform as CreatorPlatform))
  )
    return false;
  return (
    /^https:\/\//.test(String(entry.source)) &&
    /^(?:https:\/\/|local-upload:[A-Za-z0-9._-]+$)/.test(String(entry.sourceImage)) &&
    /^\/assets\/soul-schemes\/[a-z0-9-]+\.png$/.test(String(entry.image)) &&
    /^eN[A-Za-z0-9+/=]+$/.test(String(entry.payload)) &&
    /^[a-f0-9]{64}$/.test(String(entry.sourceImageSha256))
  );
}

/**
 * 只发布近 180 天内、来源齐全且弃置和强化配套完整的作者组；任一条目超期或缺码整组不上架。
 * @param collections 已核对作者组。
 * @param optionsOrYear 滑动窗口配置（兼容传入年份数字时自动换算至年底）。
 * @returns 可直接展示的完整目录。
 */
export function publishCreatorCollections(
  collections: readonly CreatorCollection[],
  optionsOrYear: CreatorPublishOptions | number = {},
): CreatorScheme[] {
  const options: CreatorPublishOptions =
    typeof optionsOrYear === 'number'
      ? { nowDate: `${optionsOrYear}-12-31`, maxAgeDays: 366 }
      : optionsOrYear;
  const nowDate = options.nowDate ?? DEFAULT_CREATOR_REFERENCE_DATE;
  const maxAgeDays = options.maxAgeDays ?? DEFAULT_CREATOR_MAX_AGE_DAYS;
  const published: CreatorScheme[] = [];
  const ids = new Set<string>();
  for (const collection of collections) {
    const entries = collection.entries.filter((entry) => isPublishable(entry, nowDate, maxAgeDays));
    if (!entries.length || entries.length !== collection.entries.length || !collection.tiers.length)
      continue;
    if (entries.some((entry) => entry.author !== collection.author || ids.has(entry.id))) continue;
    if (new Set(entries.map((entry) => entry.id)).size !== entries.length) continue;
    if (entries.some((entry) => entry.tier !== '通用' && !collection.tiers.includes(entry.tier)))
      continue;
    if (
      !collection.tiers.every((tier) =>
        ['discard', 'enhance'].every((kind) =>
          entries.some(
            (entry) => entry.kind === kind && (entry.tier === tier || entry.tier === '通用'),
          ),
        ),
      )
    )
      continue;
    published.push(...entries);
    entries.forEach((entry) => ids.add(entry.id));
  }
  return published;
}

export type { CreatorCollection };
