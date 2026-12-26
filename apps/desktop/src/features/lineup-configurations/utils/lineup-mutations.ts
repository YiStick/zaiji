/**
 * @file 阵容文档与档位不可变更新纯函数辅助：克隆档位、更新单槽位、交换槽位顺位。
 */
import type { LineupDocument, LineupVariant, ShikigamiSlotConfig } from '../model/lineup-types';

/** 复制当前激活档位生成独立新档位并切换选中。@param doc 当前文档。@returns 更新后的文档。 */
export function appendClonedVariant(doc: LineupDocument): LineupDocument {
  const base = doc.variants.find((item) => item.id === doc.activeVariantId) ?? doc.variants[0];
  const nextId = `${doc.id}-v-${Date.now().toString(36)}`;
  const cloned: LineupVariant = {
    ...(JSON.parse(JSON.stringify(base)) as LineupVariant),
    id: nextId,
    name: `配置档位 ${doc.variants.length + 1}`,
    officialLongCode: '',
    officialShortCode: '',
  };
  return { ...doc, activeVariantId: nextId, variants: [...doc.variants, cloned] };
}

/** 不可变更新文档中的当前激活档位（自动兼容失配 activeVariantId 回退首档位）。@param doc 当前文档。@param updater 档位更新器。@returns 新文档。 */
export function mapActiveVariant(
  doc: LineupDocument,
  updater: (variant: LineupVariant) => LineupVariant,
): LineupDocument {
  const effectiveId = doc.variants.some((item) => item.id === doc.activeVariantId)
    ? doc.activeVariantId
    : doc.variants[0]?.id;
  return {
    ...doc,
    activeVariantId: effectiveId ?? doc.activeVariantId,
    variants: doc.variants.map((variant) =>
      variant.id === effectiveId ? updater(variant) : variant,
    ),
  };
}

/** 调换档位内两个相邻式神槽位顺序。@param variant 当前档位。@param index 原索引。@param delta 位移。@returns 新档位。 */
export function swapVariantSlots(
  variant: LineupVariant,
  index: number,
  delta: -1 | 1,
): LineupVariant {
  const target = index + delta;
  if (target < 0 || target >= variant.slots.length) return variant;
  const nextSlots: ShikigamiSlotConfig[] = [...variant.slots];
  [nextSlots[index], nextSlots[target]] = [nextSlots[target], nextSlots[index]];
  return { ...variant, slots: nextSlots };
}

/** 按精确 `(docId, variantId, slotId)` 三元组不可变更新指定槽位，未命中或引用未变时返回 null。 */
export function updateTargetedDocumentSlot(
  documents: readonly LineupDocument[],
  docId: string,
  variantId: string,
  slotId: string,
  updater: (slot: ShikigamiSlotConfig) => ShikigamiSlotConfig,
): LineupDocument | null {
  const targetDoc = documents.find((doc) => doc.id === docId);
  if (!targetDoc) return null;
  let changed = false;
  const variants = targetDoc.variants.map((variant) => {
    if (variant.id !== variantId) return variant;
    const slots = variant.slots.map((slot) => {
      if (slot.id !== slotId) return slot;
      const next = updater(slot);
      if (next !== slot) changed = true;
      return next;
    });
    return changed ? { ...variant, slots } : variant;
  });
  return changed ? { ...targetDoc, updatedAt: new Date().toISOString(), variants } : null;
}
