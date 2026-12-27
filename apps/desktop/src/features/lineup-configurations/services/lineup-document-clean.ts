/**
 * @file 经结构校验通过后的阵容文档白名单深拷贝与 `taPreservedMeta` / `activeVariantId` 归一化辅助。
 */
import type { LineupDocument, LineupVariant } from '../model/lineup-types';
import { sanitizeTaPreservedMeta } from '../model/ta-preserved-serde';

/** 按白名单字段拷贝已通过结构校验的阵容文档，剥离未知字段并清洗 `taPreservedMeta`。 */
export function cloneValidatedLineupDocument(rec: LineupDocument): LineupDocument {
  const variants: LineupVariant[] = rec.variants.map((v) => {
    const cleanMeta = sanitizeTaPreservedMeta(v.taPreservedMeta);
    return {
      id: v.id,
      name: v.name,
      tag: v.tag,
      officialLongCode: v.officialLongCode,
      officialShortCode: v.officialShortCode,
      preferredCopyTrack: v.preferredCopyTrack,
      onmyoji: v.onmyoji,
      slots: v.slots,
      relations: v.relations,
      flowSteps: v.flowSteps,
      ...(cleanMeta ? { taPreservedMeta: cleanMeta } : {}),
    };
  });
  const activeVariantId =
    typeof rec.activeVariantId === 'string' && variants.some((v) => v.id === rec.activeVariantId)
      ? rec.activeVariantId
      : variants[0].id;
  return {
    id: rec.id,
    title: rec.title,
    category: rec.category,
    difficulty: rec.difficulty,
    author: rec.author,
    summary: rec.summary,
    starred: rec.starred,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    activeVariantId,
    variants,
  };
}
