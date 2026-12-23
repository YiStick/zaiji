/**
 * @file 加载并还原内置 2 套高质量示范阵容（数据文件位于 builtin-lineups.json，含真实式神/御魂编号与仓库 `|TA|` 样本）。
 */
import { createDefaultOnmyojiSlot } from '../model/lineup-constants';
import type {
  BattleFlowStep,
  LineupCategory,
  LineupDocument,
  SpeedRelationRule,
} from '../model/lineup-types';
import rawBuiltins from './builtin-lineups.json';
import { buildBuiltinSlot } from './builtin-slot-builder';
import type { BuiltinSlotSpec } from './builtin-slot-builder';

/** JSON 中单档位原始数据结构。 */
interface RawBuiltinVariant {
  /** 档位基础信息、绑定短码、默认复制轨与契灵编号。 */
  readonly id: string;
  readonly name: string;
  readonly tag: string;
  readonly officialShortCode: string;
  readonly preferredCopyTrack: 'long' | 'short';
  readonly hunlingId: number | null;
  /** 槽位紧凑元组、跨成员关系与流程节点。 */
  readonly slots: readonly BuiltinSlotSpec[];
  readonly relations: readonly SpeedRelationRule[];
  readonly flowSteps: readonly BattleFlowStep[];
}

/** JSON 中单套内置阵容原始数据结构。 */
interface RawBuiltinDoc {
  /** 文档元数据与档位列表。 */
  readonly id: string;
  readonly title: string;
  readonly category: LineupCategory;
  readonly difficulty: number;
  readonly author: string;
  readonly summary: string;
  readonly starred: boolean;
  readonly activeVariantId: string;
  readonly variants: readonly RawBuiltinVariant[];
}

/** 构造内置 2 套高质量示范阵容。@returns 独立副本数组，可直接作为本地库初始内容。 */
export function createBuiltinLineupDocuments(): LineupDocument[] {
  const createdAt = '2026-01-01T00:00:00.000Z';
  const records = rawBuiltins as unknown as readonly RawBuiltinDoc[];
  return records.map((doc) => ({
    id: doc.id,
    title: doc.title,
    category: doc.category,
    difficulty: doc.difficulty,
    author: doc.author,
    summary: doc.summary,
    starred: doc.starred,
    createdAt,
    updatedAt: createdAt,
    activeVariantId: doc.activeVariantId,
    variants: doc.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      tag: variant.tag,
      officialLongCode: '',
      officialShortCode: variant.officialShortCode,
      preferredCopyTrack: variant.preferredCopyTrack,
      onmyoji: { ...createDefaultOnmyojiSlot(), hunlingId: variant.hunlingId },
      slots: variant.slots.map(buildBuiltinSlot),
      relations: variant.relations.map((item) => ({ ...item })),
      flowSteps: variant.flowSteps.map((item) => ({ ...item })),
      taPreservedMeta: null,
    })),
  }));
}
