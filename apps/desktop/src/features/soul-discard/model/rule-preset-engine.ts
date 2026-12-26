/** @file v2 满级御魂整理主引擎：按套装哈希索引执行 P0 硬保护 → P1 极值保护 → P2/P3 逐套式神评估 → P4 同款冗余降级。 */
import { suitNameOf } from '../../../shared/catalog/soul-suit-index';
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { soulPosition } from '../../souls/souls';
import { prepareDiscardRows } from './discard-input';
import {
  applySameKindRedundancy,
  summarizeRuleRows,
  verifyRuleBatchRows,
} from './rule-preset-batch';
import {
  checkExtremeProtection,
  compareGroupEvaluations,
  evaluateSoulAgainstGroup,
  indexGroupsBySet,
} from './rule-preset-evaluator';
import { collectMatchedGroups } from './rule-preset-scope';
import type { DiscardSeverity, SoulArchetypeCode, SoulRulePreset } from './rule-preset-types';
import { skippedSoulPlanCount } from './saved-soul-plans';
import { SOUL_ARCHETYPE_MAP } from './soul-archetypes';
import { discardInnateBonus } from './soul-kind';
import {
  evaluateSubstatsForKeys,
  extractSoulRollProfile,
  type SoulSubstatDetail,
} from './soul-substat-metrics';

/** 单件 +15 御魂经 v2 规则引擎评估后的完整结果。 */
export interface RuleEvaluationRow {
  readonly soul: SoulRecord;
  readonly uid: string;
  readonly order: number;
  readonly setName: string;
  readonly suitId: number;
  readonly position: number | null;
  readonly mainAttr: string | null;
  readonly innateAttr: { key: string; value: number; text: string } | null;
  status: 'protected' | 'needs-data' | 'keep' | 'candidate';
  severity: DiscardSeverity | null;
  discardCategory: DiscardSeverity | null;
  readonly initialLegs: 2 | 3 | 4 | null;
  readonly maxPossibleUpgrades: number | null;
  readonly effectiveUpgrades: number | null;
  readonly wastedUpgrades: number | null;
  readonly effectiveScore: number | null;
  readonly substats: readonly SoulSubstatDetail[];
  readonly bestGroupId: string | null;
  readonly bestGroupName: string | null;
  readonly bestArchetype: SoulArchetypeCode | null;
  readonly bestArchetypeName: string | null;
  readonly bestHeroes: readonly string[];
  failReason: string | null;
  readonly matchedGroupIds: readonly string[];
  readonly protectionReason: string | null;
  excellentSameKindCount: number;
  betterSameKindCount: number;
  reasons: readonly string[];
  readonly scoreIssue: string | null;
}

/** 本次满级分析的顶部指标摘要。 */
export interface RuleAnalysisSummary {
  readonly totalAnalyzed: number;
  readonly skippedInPlan: number;
  readonly keepCount: number;
  readonly keptCount: number;
  readonly protectedCount: number;
  readonly candidateCount: number;
  readonly strongDiscardCount: number;
  readonly strongCandidateCount: number;
  readonly moderateDiscardCount: number;
  readonly redundancyDiscardCount: number;
  readonly normalCandidateCount: number;
  readonly needsDataCount: number;
}

/** 使用指定 v2 规则方案分析快照中全部 +15 御魂（P0→P4 全流程）。@param snapshot 快照。@param preset 方案。@returns 分析结果与摘要。 */
export function analyzeWithRulePreset(
  snapshot: AccountSnapshot,
  preset: SoulRulePreset,
): { rows: RuleEvaluationRow[]; summary: RuleAnalysisSummary } {
  const skippedInPlan = skippedSoulPlanCount(snapshot);
  const { bySet, globalGroups, setsByGroup } = indexGroupsBySet(preset.groups);
  const rows: RuleEvaluationRow[] = prepareDiscardRows(snapshot).map((base, idx) => {
    const setName = suitNameOf(base.soul.suitId);
    const position = soulPosition(base.soul.equipId);
    const mainAttr = Object.keys(base.soul.baseAttrs ?? {})[0] ?? null;
    const innateRaw = discardInnateBonus(base.soul);
    const innateAttr = innateRaw && typeof innateRaw === 'object' ? innateRaw : null;
    const profile = extractSoulRollProfile(base.soul, base.scoreIssue ?? null);
    const baseRow: RuleEvaluationRow = {
      soul: base.soul,
      uid: base.uid,
      order: base.order ?? idx + 1,
      setName,
      suitId: Number(base.soul.suitId ?? 0),
      position,
      mainAttr,
      innateAttr,
      status: base.status === 'protected' ? 'protected' : 'needs-data',
      severity: null,
      discardCategory: null,
      initialLegs: profile?.initialLegs ?? null,
      maxPossibleUpgrades: profile?.maxPossibleUpgrades ?? null,
      effectiveUpgrades: null,
      wastedUpgrades: null,
      effectiveScore: null,
      substats: [],
      bestGroupId: null,
      bestGroupName: null,
      bestArchetype: null,
      bestArchetypeName: null,
      bestHeroes: [],
      failReason: null,
      matchedGroupIds: [],
      protectionReason: null,
      excellentSameKindCount: 0,
      betterSameKindCount: 0,
      reasons: base.reasons,
      scoreIssue: base.scoreIssue ?? null,
    };
    const assistEnabled =
      preset.upgradePolicy.includeAssist &&
      base.status === 'protected' &&
      base.soul.inPlan === false &&
      !base.scoreIssue &&
      base.reasons.length === 1 &&
      base.reasons[0] === '助势六件套尚未纳入此满级标准，先保留';
    if ((!assistEnabled && base.status !== 'keep') || !profile) return baseRow;
    const protectionReason = checkExtremeProtection(base.soul, profile, position, mainAttr, preset);
    const evaluations = collectMatchedGroups(
      bySet.get(setName),
      globalGroups,
      setName,
      position,
      mainAttr,
      innateAttr?.key ?? null,
      (g) => evaluateSoulAgainstGroup(base.soul, profile, mainAttr, g, preset, setsByGroup.get(g)),
    ).sort(compareGroupEvaluations);
    const passed = evaluations.filter((e) => e.passed);
    const best = evaluations[0];
    const bestArchetype = best?.group.archetype ?? null;
    const bestMeta = {
      bestGroupId: best?.group.id ?? null,
      bestGroupName: best?.group.name ?? null,
      bestArchetype,
      bestArchetypeName: bestArchetype ? SOUL_ARCHETYPE_MAP[bestArchetype].name : null,
      bestHeroes: best?.group.heroes ?? [],
      effectiveUpgrades: best?.evalResult.effectiveUpgrades ?? 0,
      wastedUpgrades: best?.evalResult.wastedUpgrades ?? profile.maxPossibleUpgrades,
      effectiveScore: best?.evalResult.effectiveScore ?? 0,
      scoreIssue: null,
    };

    if (protectionReason || passed.length > 0) {
      return {
        ...baseRow,
        ...bestMeta,
        status: 'keep',
        substats: best?.evalResult.details ?? [],
        matchedGroupIds: passed.map((e) => e.group.id),
        protectionReason,
        reasons: [
          ...(protectionReason ? [protectionReason] : []),
          ...passed.map(
            (e) =>
              `${e.group.name}达标（有效强化 ${e.evalResult.effectiveUpgrades}/${profile.maxPossibleUpgrades} 次）`,
          ),
        ],
      };
    }
    const failReason = best?.failReason ?? (best ? '未达到当前档位保留线' : '无匹配流派规则');
    const failCategory: DiscardSeverity = best?.failCategory ?? 'strong';
    const evalRes = best?.evalResult ?? evaluateSubstatsForKeys(profile, [], [], []);
    return {
      ...baseRow,
      ...bestMeta,
      effectiveUpgrades: evalRes.effectiveUpgrades,
      wastedUpgrades: evalRes.wastedUpgrades,
      effectiveScore: evalRes.effectiveScore,
      status: 'candidate',
      severity: failCategory,
      discardCategory: failCategory,
      substats: evalRes.details,
      failReason,
      reasons: [failReason],
    };
  });

  applySameKindRedundancy(rows, preset);
  return { rows, summary: summarizeRuleRows(rows, skippedInPlan) };
}

/** 复核规则引擎报告中勾选的待弃置批次，防止误含方案中或已达保留线的御魂。@param snapshot 快照。@param rows 报告。@param selected 勾选编号。@param preset 方案。@returns 复核结论。 */
export function reviewRuleBatch(
  snapshot: AccountSnapshot,
  rows: readonly RuleEvaluationRow[],
  selected: readonly string[],
  preset: SoulRulePreset,
) {
  const freshRows = analyzeWithRulePreset(snapshot, preset).rows;
  return verifyRuleBatchRows(snapshot, rows, selected, freshRows);
}
