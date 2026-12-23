/** @file 将游戏御魂方案原始分组和库存实例关联为可浏览的列表。 */
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import type { TeamPresetData } from '../../../shared/types/team-preset-types';
import { parseSoulPlanGroups, parseSoulPlans } from './soul-plan-validation';
import { summarizeSoulCombination } from './soul-combination';
import type { SoulCombination } from './soul-combination';

/** 列表中单条可浏览的配装。 */
export interface SoulPlanEntry {
  /** 原始方案槽号和可读名称。 */
  readonly index: number;
  readonly name: string;
  /** 方案引用件数、已匹配的具体御魂和完整配装的套装概要。 */
  readonly count: number;
  readonly souls: readonly SoulRecord[];
  readonly combination: SoulCombination | null;
  /** 已知队伍与式神名称，null 表示绑定关系未读取。 */
  readonly bindings: readonly string[] | null;
}

/** 一个游戏分组与原顺序的方案。 */
export interface SoulPlanGroupView {
  /** 分组稳定编号和游戏原名。 */
  readonly id: string;
  readonly name: string;
  /** 仅包含游戏库中被本组引用的方案。 */
  readonly entries: readonly SoulPlanEntry[];
}

/** 方案库浏览所需的分组、方案与库存状态。 */
interface SoulPlanList {
  /** 方案原序和已知分组，缺少分组记录时保留未知。 */
  readonly entries: readonly SoulPlanEntry[];
  readonly groups: readonly SoulPlanGroupView[] | null;
  /** 是否有完整的库存可用来确认方案引用的御魂仍在。 */
  readonly inventoryRead: boolean;
}

/** 生成当前档案的配装列表。@param snapshot 账号快照。@param presets 用来解析绑定名称的队伍资料。@returns 游戏方案库或未读取状态。 */
export function buildSoulPlanList(
  snapshot: AccountSnapshot,
  presets: TeamPresetData | null,
): SoulPlanList | null {
  /** plans 是完整库，空数组表示已成功读取且没有保存方案。 */
  const plans = parseSoulPlans(snapshot.soul_plans);
  if (plans === null) return null;
  /** inventory、inventoryRead 与索引分别提供御魂原始数据、完整性和实例查找。 */
  const inventory = Array.isArray(snapshot.souls) ? snapshot.souls : null;
  const inventoryRead = inventory !== null && !snapshot.errors?.souls;
  const soulById = new Map<string, SoulRecord>();
  for (const soul of inventory ?? []) {
    if (soul?.uid != null && soul.uid !== '') soulById.set(String(soul.uid), soul);
  }
  /** teamNames 和 heroNames 只按该次快照的具体实例解析绑定。 */
  const teamNames = new Map(presets?.teams.map((team) => [team.id, team.name]));
  const heroNames = new Map(
    (snapshot.heroes ?? []).map((hero) => [
      String(hero.heroUid ?? hero.uid),
      shikigamiCatalog[String(hero.heroId)]?.name ?? hero.name,
    ]),
  );
  /** 描述已绑定的队伍与式神。@param teamId 队伍编号。@param heroUid 式神实例编号。@returns 可读名称。 */
  function describeBinding(teamId: string, heroUid: string): string {
    return `${teamNames.get(teamId) || '未知队伍'} · ${heroNames.get(heroUid) || '未知式神'}`;
  }
  /** entries 保留独立配装及有名称的空方案，组内引用使用原始槽号。 */
  const entries = plans.map((plan): SoulPlanEntry => {
    /** referenced 排除空槽；souls 只保留已匹配的实例，缺失通过件数差体现。 */
    const referenced = plan.uids.filter((uid): uid is string => uid !== null);
    const souls = referenced.flatMap((uid) => {
      /** soul 只能从同次快照查到。 */
      const soul = soulById.get(uid);
      return soul ? [soul] : [];
    });
    return {
      index: plan.index,
      name: plan.name?.trim() ? plan.name : `方案 ${plan.index}`,
      count: referenced.length,
      souls,
      combination: souls.length === referenced.length ? summarizeSoulCombination(souls) : null,
      bindings:
        plan.bindings?.map(({ teamId, heroUid }) => describeBinding(teamId, heroUid)) ?? null,
    };
  });
  /** byIndex 和 groups 确保分组中的每条引用指向库内实际方案。 */
  const byIndex = new Map(entries.map((entry) => [entry.index, entry]));
  const groups = parseSoulPlanGroups(snapshot.soul_plan_groups, new Set(byIndex.keys()));
  return {
    inventoryRead,
    entries,
    groups:
      groups?.map(({ id, name, planIndices }) => ({
        id,
        name,
        entries: planIndices.map((index) => byIndex.get(index)!),
      })) ?? null,
  };
}
