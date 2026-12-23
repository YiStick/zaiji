/**
 * @file 结合当前账号快照核验阵容槽位的式神持有、六星状态、技能练度及契灵库存。
 */
import contractSpirits from '../../../shared/catalog/data/contract-spirits.json';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { CharacterRecord } from '../../../shared/types/character-types';
import { extractHeroSkillLevels, pickBestHeroInstance } from './lineup-hero-match';
import type {
  LineupRuleIssue,
  LineupVariant,
  ShikigamiSlotConfig,
  SlotAccountHealth,
} from './lineup-types';

/** 契灵名称映射。 */
const hunlingNames: Readonly<Record<string, { readonly name: string }>> = contractSpirits;

/** 账号练度核验汇总结果。 */
export interface LineupAccountCheckSummary {
  /** 是否关联有效快照、各槽位状态、达标/总数及问题列表。 */
  readonly linked: boolean;
  readonly bySlotId: Readonly<Record<string, SlotAccountHealth>>;
  readonly readyCount: number;
  readonly totalRequired: number;
  readonly issues: readonly LineupRuleIssue[];
}

/** 构造槽位体检状态对象。@param slotId 槽位。@param status 状态。@param label 徽标。@param detail 说明。@param ownedStar 星级。@param ownedSkills 技能。@returns 状态对象。 */
function makeHealth(
  slotId: string,
  status: SlotAccountHealth['status'],
  label: string,
  detail: string,
  ownedStar: number | null = null,
  ownedSkills: readonly number[] | null = null,
): SlotAccountHealth {
  return { slotId, status, label, detail, ownedStar, ownedSkills };
}

/** 核验单个式神槽位的持有与练度。@param slot 式神槽位。@param heroesById 分组索引。@returns 槽位状态与问题列表。 */
function checkSingleSlot(
  slot: ShikigamiSlotConfig,
  heroesById: ReadonlyMap<string, readonly CharacterRecord[]>,
): { readonly health: SlotAccountHealth; readonly issues: readonly LineupRuleIssue[] } {
  if (slot.heroId === null) {
    return {
      health: makeHealth(slot.id, 'unlinked', '未配置式神', '尚未选择目标式神'),
      issues: [],
    };
  }
  const heroName = shikigamiCatalog[String(slot.heroId)]?.name ?? `式神 #${slot.heroId}`;
  const matches = heroesById.get(String(slot.heroId));
  if (!matches || matches.length === 0) {
    const detail =
      slot.substitutes.length > 0
        ? `当前账号未持有「${heroName}」，可考虑切换为已配置的替代式神。`
        : `当前账号未持有「${heroName}」，请确认角色快照或调整替补方案。`;
    return {
      health: makeHealth(slot.id, 'missing', '未持有', `当前账号未检测到「${heroName}」`),
      issues: [
        {
          id: `acc-missing-${slot.id}`,
          code: 'ACCOUNT_HERO_MISSING',
          severity: 'error',
          category: 'account-health',
          title: `账号缺少式神：${heroName}`,
          detail,
          slotId: slot.id,
        },
      ],
    };
  }
  const best = pickBestHeroInstance(matches);
  const ownedStar = typeof best.star === 'number' ? best.star : null;
  const ownedSkills = extractHeroSkillLevels(best);
  const issues: LineupRuleIssue[] = [];
  if (ownedStar !== null && ownedStar < slot.star) {
    issues.push({
      id: `acc-star-${slot.id}`,
      code: 'ACCOUNT_STAR_LOW',
      severity: 'warning',
      category: 'account-health',
      title: `${heroName} 星级未达标（${ownedStar}星 / 要求${slot.star}星）`,
      detail: `当前账号最高为 ${ownedStar} 星，低于阵容要求的 ${slot.star} 星。`,
      slotId: slot.id,
    });
  }
  /** 仅比对实有技能与要求技能重叠的真实槽位数，避免 1~2 技能式神因旧 3 位默认串误报。 */
  const compareLen = ownedSkills ? Math.min(slot.skills.length, ownedSkills.length) : 0;
  const requiredSlice = slot.skills.slice(0, compareLen);
  if (
    ownedSkills &&
    compareLen > 0 &&
    requiredSlice.some((req, idx) => (ownedSkills[idx] ?? 1) < req)
  ) {
    const ownedSlice = ownedSkills.slice(0, compareLen);
    issues.push({
      id: `acc-skill-${slot.id}`,
      code: 'ACCOUNT_SKILL_LOW',
      severity: 'warning',
      category: 'account-health',
      title: `${heroName} 技能未达标（实有 ${ownedSlice.join('')} / 要求 ${requiredSlice.join('')}）`,
      detail: `账号内「${heroName}」技能等级为 ${ownedSlice.join('/')}，低于目标 ${requiredSlice.join('/')}。`,
      slotId: slot.id,
    });
  }
  if (issues.length > 0) {
    const detail = issues.map((i) => i.title).join('；');
    return {
      health: makeHealth(slot.id, 'warning', '练度待提升', detail, ownedStar, ownedSkills),
      issues,
    };
  }
  const skillText = ownedSkills ? ownedSkills.join('') : '已持有';
  return {
    health: makeHealth(
      slot.id,
      'ready',
      '已达标',
      `${ownedStar ?? '?'}星 · 技能 ${skillText}`,
      ownedStar,
      ownedSkills,
    ),
    issues: [],
  };
}

/** 执行当前档位与账号快照的练度体检。@param variant 阵容档位。@param snapshot 账号快照（可为空）。@returns 练度体检汇总。 */
export function evaluateAccountHealth(
  variant: LineupVariant,
  snapshot: AccountSnapshot | null | undefined,
): LineupAccountCheckSummary {
  const bySlotId: Record<string, SlotAccountHealth> = {};
  if (!snapshot || !Array.isArray(snapshot.heroes)) {
    for (const slot of variant.slots) {
      bySlotId[slot.id] = makeHealth(slot.id, 'unlinked', '未读号', '读取角色快照后自动体检练度');
    }
    return { linked: false, bySlotId, readyCount: 0, totalRequired: 0, issues: [] };
  }
  const heroesById = new Map<string, CharacterRecord[]>();
  for (const hero of snapshot.heroes) {
    const key = String(hero.heroId);
    const list = heroesById.get(key) ?? [];
    list.push(hero);
    heroesById.set(key, list);
  }
  const issues: LineupRuleIssue[] = [];
  let readyCount = 0;
  let totalRequired = 0;
  for (const slot of variant.slots) {
    const result = checkSingleSlot(slot, heroesById);
    bySlotId[slot.id] = result.health;
    if (slot.heroId !== null) {
      totalRequired++;
      if (result.health.status === 'ready') readyCount++;
    }
    issues.push(...result.issues);
  }
  if (variant.onmyoji.hunlingId !== null && Array.isArray(snapshot.hunlings)) {
    const hasHunling = snapshot.hunlings.some(
      (item) => Number(item.id) === variant.onmyoji.hunlingId,
    );
    if (!hasHunling) {
      const name =
        hunlingNames[String(variant.onmyoji.hunlingId)]?.name ??
        `契灵 #${variant.onmyoji.hunlingId}`;
      issues.push({
        id: 'acc-hunling-missing',
        code: 'ACCOUNT_HUNLING_MISSING',
        severity: 'warning',
        category: 'account-health',
        title: `账号缺少推荐契灵：${name}`,
        detail: `当前角色契灵库存中未找到「${name}」，可替换为火灵/镇墓兽或其他可用契灵。`,
        slotId: 'onmyoji',
      });
    }
  }
  return { linked: true, bySlotId, readyCount, totalRequired, issues };
}
