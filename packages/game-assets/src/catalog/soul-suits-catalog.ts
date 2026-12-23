/** @file 78 套御魂目录、属性方向与数据驱动 sixPieceEligible 六件套索引。 */
import rawSuits from "../../data/soul-suits.json" with { type: "json" };

/** 御魂套装机制大类：普通四件套 / 首领两件套 / 助势六件套。 */
export type SoulSuitKind = "normal" | "boss" | "assist";

/** 单套御魂标准元数据契约。 */
export interface SoulSuitMeta {
  readonly id: string;
  readonly name: string;
  readonly direction: string;
  readonly kind: SoulSuitKind;
  /** 是否支持 6 件套计算模式（数据驱动御魂计算器，免业务硬编码）。 */
  readonly sixPieceEligible: boolean;
  /** 助势六件套专属倾向说明。 */
  readonly sixPieceFocus?: string;
}

/** 校验原始 JSON 为只读御魂目录元数据数组。 */
export function parseSoulSuits(raw: unknown): readonly SoulSuitMeta[] {
  if (!Array.isArray(raw)) throw new Error("soul-suits.json 必须为数组");
  return raw.map((item: unknown, idx) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`御魂目录第 ${idx} 项格式无效`);
    }
    const r = item as Record<string, unknown>;
    if (
      typeof r.id !== "string" ||
      typeof r.name !== "string" ||
      typeof r.direction !== "string" ||
      (r.kind !== "normal" && r.kind !== "boss" && r.kind !== "assist") ||
      typeof r.sixPieceEligible !== "boolean"
    ) {
      throw new Error(`御魂目录第 ${idx} 项字段缺失`);
    }
    return {
      id: r.id,
      name: r.name,
      direction: r.direction,
      kind: r.kind,
      sixPieceEligible: r.sixPieceEligible,
      ...(typeof r.sixPieceFocus === "string"
        ? { sixPieceFocus: r.sixPieceFocus }
        : {}),
    };
  });
}

/** 全量 78 套御魂元数据只读数组。 */
export const SOUL_SUITS_CATALOG: readonly SoulSuitMeta[] =
  /*#__PURE__*/ parseSoulSuits(rawSuits);

/** 惰性御魂编号与名称双索引，避免仅读取目录数组时在模块顶层预先分配 Map。 */
interface SoulSuitIndexes {
  readonly byId: ReadonlyMap<string, SoulSuitMeta>;
  readonly byName: ReadonlyMap<string, SoulSuitMeta>;
}

let cachedIndexes: SoulSuitIndexes | null = null;

/** 首次查询时惰性构建御魂 O(1) 编号与名称索引。 */
function getSoulSuitIndexes(): SoulSuitIndexes {
  if (!cachedIndexes) {
    cachedIndexes = {
      byId: new Map<string, SoulSuitMeta>(
        SOUL_SUITS_CATALOG.map((s) => [s.id, s]),
      ),
      byName: new Map<string, SoulSuitMeta>(
        SOUL_SUITS_CATALOG.map((s) => [s.name, s]),
      ),
    };
  }
  return cachedIndexes;
}

/** 按套装编号或名称 O(1) 查询御魂元数据。 */
export function getSoulSuitMeta(idOrName: string): SoulSuitMeta | undefined {
  const { byId, byName } = getSoulSuitIndexes();
  return byId.get(idOrName) ?? byName.get(idOrName);
}

/** 判断指定御魂编号或名称是否具备六件套计算资格。 */
export function isSixPieceEligibleSuit(idOrName: string): boolean {
  return Boolean(getSoulSuitMeta(idOrName)?.sixPieceEligible);
}
