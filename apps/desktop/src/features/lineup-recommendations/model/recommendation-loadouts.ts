/**
 * @file 加载并规范化已核实的离线阵容配装分片，将御魂简称、契灵名与阴阳师名映射到图鉴编号。
 */
import contractSpirits from '../../../shared/catalog/data/contract-spirits.json';
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import { suitNameById } from '../../../shared/catalog/soul-suit-index';
import { BUILTIN_LOADOUT_SHARDS } from './recommendation-loadout-shards';
import type { RecommendationHunling, RecommendationSoulSet } from './recommendation-types';

/** 离线配装分片中单条阴阳师与契灵配置。 */
export interface RawOnmyojiLoadout {
  /** 明确阴阳师/英杰名称列表（支持备选，如 ["源赖光", "源博雅"]）。 */
  readonly names?: readonly string[];
  /** 行动策略、技能与配速，缺失不填写。 */
  readonly action?: string;
  readonly skills?: string;
  readonly speed?: string;
  /** 契灵名称与补充说明；无需契灵时省略。 */
  readonly hunling?: { readonly name: string; readonly detail?: string };
  /** 阴阳师与契灵详细说明。 */
  readonly loadoutDetail?: string;
}

/** 离线配装分片中单个式神槽位的核实配置。 */
export interface RawMemberLoadout {
  /** 按规范成员名或槽位序号（从 0 开始，用于双号同名式神区分）匹配。 */
  readonly memberName?: string;
  readonly slotIndex?: number;
  /** 行动策略、技能门槛、御魂列表、紧凑文案、主属性、配速与详情。 */
  readonly action?: string;
  readonly skills?: string;
  readonly souls?: readonly string[];
  readonly soulText?: string;
  readonly mainStats?: string;
  readonly speed?: string;
  readonly loadoutDetail?: string;
}

/** 离线配装分片中单套阵容的完整补充资料。 */
export interface RawLineupLoadout {
  /** 核实来源说明（如原视频 BV 号、原稿说明等）。 */
  readonly source?: string;
  /** 已核实的原始官方离线 `#TA#` 长码（缺失时不编造）。 */
  readonly taLongCode?: string | null;
  /** 阴阳师及契灵配置。 */
  readonly onmyoji?: RawOnmyojiLoadout;
  /** 式神成员配装列表。 */
  readonly members?: readonly RawMemberLoadout[];
}

/** 常见御魂简称到官方标准名称的显式映射。 */
const SOUL_ALIASES: Readonly<Record<string, string>> = {
  歌姬: '鬼灵歌伎',
  歌伎: '鬼灵歌伎',
  片叶: '片叶之苇',
  海月: '海月火玉',
  招财: '招财猫',
  地藏: '地藏像',
  吊瓶火: '钓瓶火',
  日女: '日女巳时',
  魍魉: '魍魉之匣',
  涅槃: '涅槃之火',
};

/** 套装标准名到图鉴编号的反查索引。 */
const suitIdByName = new Map<string, string>(
  Object.entries(suitNameById).map(([id, name]) => [name, id]),
);

/** 契灵名称到编号（100..107）的反查索引，排除术印编号。 */
const hunlingIdByName = new Map<string, string>();
for (const [id, entry] of Object.entries(contractSpirits)) {
  if (Number(id) >= 100 && entry?.name) hunlingIdByName.set(entry.name, id);
}

/** 阴阳师/英杰名称到图鉴头像的索引。 */
const roleAvatarByName = new Map<string, string>(
  [...roleCatalog.values()].map((role) => [role.name, role.avatar]),
);

/** 合并全部配装分片形成的稳定编号索引。 */
const loadoutsByLineupId = new Map<string, RawLineupLoadout>();
for (const shard of BUILTIN_LOADOUT_SHARDS) {
  for (const [lineupId, record] of Object.entries(shard)) {
    loadoutsByLineupId.set(lineupId, record);
  }
}

/**
 * 将御魂名称列表解析为带图鉴编号的套装引用。
 * @param souls 原稿或核实配置中的御魂名称数组。
 * @returns 规范化套装列表；空数组时返回 null。
 */
export function resolveSoulSets(
  souls: readonly string[] | undefined,
): readonly RecommendationSoulSet[] | null {
  if (!souls || souls.length === 0) return null;
  return souls.map((raw) => {
    /** canonical 统一常见御魂简称，散件保持 null 编号。 */
    const trimmed = raw.trim();
    const canonical = SOUL_ALIASES[trimmed] ?? trimmed;
    const id = suitIdByName.get(canonical) ?? null;
    return { id, name: canonical };
  });
}

/**
 * 解析契灵配置并匹配本地契灵编号（多选表达取首个可识别契灵编号）。
 * @param hunling 原始契灵对象。
 * @returns 规范契灵对象，缺失时返回 null。
 */
export function resolveHunling(
  hunling: RawOnmyojiLoadout['hunling'],
): RecommendationHunling | null {
  if (!hunling?.name?.trim()) return null;
  /** primary 取斜线分隔的首个契灵名称以匹配图标。 */
  const primary = hunling.name.split('/')[0].trim();
  return {
    id: hunlingIdByName.get(primary) ?? null,
    name: hunling.name.trim(),
    detail: hunling.detail?.trim() || null,
  };
}

/**
 * 解析明确阴阳师名称与首位头像路径。
 * @param names 阴阳师或英杰名称列表。
 * @returns 合并展示名称及首位头像地址；未指定时返回 null。
 */
export function resolveOnmyojiIdentity(
  names: readonly string[] | undefined,
): { readonly name: string; readonly avatar: string | null } | null {
  if (!names || names.length === 0) return null;
  const clean = names.map((item) => item.trim()).filter(Boolean);
  if (clean.length === 0) return null;
  return {
    name: clean.join(' / '),
    avatar: roleAvatarByName.get(clean[0]) ?? null,
  };
}

/**
 * 查询指定推荐阵容的内置离线配装数据。
 * @param lineupId 推荐阵容稳定编号。
 * @returns 内置配装对象；无配装数据时返回 null。
 */
export function getLineupLoadout(lineupId: string): RawLineupLoadout | null {
  return loadoutsByLineupId.get(lineupId) ?? null;
}
