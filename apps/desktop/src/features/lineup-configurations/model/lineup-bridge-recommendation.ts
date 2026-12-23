/**
 * @file 将内置推荐阵容（含已核实御魂、主属性、配速、阴阳师与契灵）转换为可编辑的阵容配置文档。
 */
import { recommendationMembers } from '../../lineup-recommendations/catalog';
import type {
  LineupRecommendation,
  RecommendationMember,
} from '../../lineup-recommendations/catalog';
import { cleanOfficialShortCode } from './lineup-code';
import { createDefaultOnmyojiSlot, createEmptyShikigamiSlot } from './lineup-constants';
import {
  buildRecommendationSoulRequirement,
  lookupHeroIdByCanonicalName,
  lookupRoleIdByName,
  parseActionPolicy,
} from './lineup-bridge-recommendation-parsers';
import type {
  LineupCategory,
  LineupDocument,
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
} from './lineup-types';

/** 阵容推荐条目结构化输入契约（与 LineupRecommendation 对齐）。 */
export interface RecommendationBridgeInput {
  /** 稳定编号、标题、原稿分类与难度。 */
  readonly id: string;
  readonly title: string;
  readonly categoryId: string;
  readonly difficulty: number;
  /** 官方短码、成员构成原文与操作说明。 */
  readonly schemeCode: string;
  readonly composition: string;
  readonly notes: string;
  /** 原作者与资料整理者。 */
  readonly originalAuthor: string | null;
  readonly curator: string | null;
}

/** 推荐分类到阵容配置分类映射表。 */
const REC_CATEGORY_MAP: Readonly<Record<string, LineupCategory>> = {
  souls: 'souls',
  pacts: 'pacts',
  daily: 'event',
  weekly: 'fengmo',
  'guild-casual': 'guild',
  'guild-ranked': 'guild',
};

/** 构造已核实阴阳师与契灵槽位。@param member 首列阴阳师成员。@returns 阴阳师槽位配置。 */
function buildOnmyojiSlot(member: RecommendationMember | undefined): OnmyojiSlotConfig {
  const base = createDefaultOnmyojiSlot();
  if (!member) return base;
  const roleId = lookupRoleIdByName(member.name);
  const hunlingId = member.hunling?.id ? Number(member.hunling.id) : null;
  const noteParts = [
    member.hunling && member.hunling.detail
      ? `契灵 ${member.hunling.name}（${member.hunling.detail}）`
      : null,
    member.loadoutDetail,
  ].filter(Boolean);
  return {
    ...base,
    roleId,
    aiSkill: parseActionPolicy(member.action),
    hunlingId: Number.isFinite(hunlingId) ? hunlingId : null,
    note: noteParts.join('；'),
  };
}

/** 构造单个式神槽位（含式神编号、替补、技能锁、御魂与备注）。@param member 推荐成员。@param slotNum 槽位序号(1~5)。@returns 式神槽位配置。 */
function buildShikigamiSlot(
  member: RecommendationMember | undefined,
  slotNum: number,
): ShikigamiSlotConfig {
  const empty = createEmptyShikigamiSlot(slotNum);
  if (!member) return empty;
  const candidates = member.name.split('/').map((part) => part.trim());
  const heroId = lookupHeroIdByCanonicalName(candidates[0] ?? '');
  const substitutes = candidates
    .slice(1)
    .map(lookupHeroIdByCanonicalName)
    .filter((id): id is number => id !== null && id !== heroId);
  const noteParts = [
    heroId === null ? `原稿位置：${member.originalName}` : null,
    member.speed ? `配速：${member.speed}` : null,
    member.skills ? `技能：${member.skills}` : null,
    member.loadoutDetail,
  ].filter(Boolean);

  return {
    ...empty,
    heroId,
    aiSkill: parseActionPolicy(member.action),
    soul: buildRecommendationSoulRequirement(empty.soul, member),
    substitutes,
    note: noteParts.join('；'),
  };
}

/**
 * 将阵容推荐条目转换为可编辑 `LineupDocument`，自动带出已核实的式神、御魂、主属性、配速、阴阳师与契灵。
 * @param rec 推荐条目。
 * @returns 可编辑阵容文档。
 */
export function convertRecommendationToLineupDocument(
  rec: RecommendationBridgeInput,
): LineupDocument {
  /** 通过 recommendationMembers 统一解析别名与已核实配装分片。 */
  const parsedMembers = recommendationMembers(rec as LineupRecommendation);
  const onmyojiMember = parsedMembers.find((member) => member.role === 'onmyoji');
  const heroMembers = parsedMembers.filter((member) => member.role !== 'onmyoji');
  const slots = [0, 1, 2, 3, 4].map((idx) => buildShikigamiSlot(heroMembers[idx], idx + 1));

  const now = new Date().toISOString();
  const shortCode = cleanOfficialShortCode(rec.schemeCode) ?? rec.schemeCode.trim();
  const authorParts = [rec.originalAuthor, rec.curator ? `整理：${rec.curator}` : null].filter(
    Boolean,
  );
  const variantId = `rec-v-${rec.id}`;

  return {
    id: `rec-doc-${rec.id}-${Date.now().toString(36)}`,
    title: rec.title,
    category: REC_CATEGORY_MAP[rec.categoryId] ?? 'custom',
    difficulty: Math.max(1, Math.min(6, rec.difficulty || 3)),
    author: authorParts.join(' · ') || '阵容推荐库',
    summary: rec.notes || `来源于内置推荐库（${rec.composition}）`,
    starred: false,
    createdAt: now,
    updatedAt: now,
    activeVariantId: variantId,
    variants: [
      {
        id: variantId,
        name: '推荐原稿配置',
        tag: '推荐库导入',
        officialLongCode: '',
        officialShortCode: shortCode,
        preferredCopyTrack: shortCode ? 'short' : 'long',
        onmyoji: buildOnmyojiSlot(onmyojiMember),
        slots,
        relations: [],
        flowSteps: [],
        taPreservedMeta: null,
      },
    ],
  };
}
