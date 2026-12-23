/** @file 比较同任务旧新配装，区分修复硬条件、真实提升、持平与退步。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelStats } from './panel';
import { evaluateLoadout } from './loadout-evaluation';
import { consistentEvaluationSouls } from './evaluation-identity';
import type { EvaluationProfile, LoadoutEvaluation } from './evaluation-types';

/** 单式神提升报告；没有可比较基准时不编造百分比。 */
export interface LoadoutImprovement {
  /** 分类明确拒绝不合规候选。 */
  status:
    | 'improved'
    | 'equal'
    | 'regressed'
    | 'requirements-restored'
    | 'candidate-rejected'
    | 'not-comparable';
  /** 旧新方案使用同一任务重新核算。 */
  before: LoadoutEvaluation;
  after: LoadoutEvaluation;
  /** 目标绝对变化与相对变化；相对变化的小数 0.1 表示 10%。 */
  delta: number | null;
  relative: number | null;
  /** 各项原始面板的差值与实际更换件数。 */
  panelDelta: Partial<PanelStats>;
  changedPieces: number;
}

/**
 * 比较同一库存快照、同一式神状态、同一目标及限制下的六件方案。
 * @param beforePieces 原配装。
 * @param afterPieces 新配装。
 * @param profile 共同任务，调用方不得把战斗临时增益混入其中一侧。
 * @returns 未舍入的变化和可行性分类。
 */
export function compareLoadouts(
  beforePieces: SoulRecord[],
  afterPieces: SoulRecord[],
  profile: EvaluationProfile,
): LoadoutImprovement {
  /** before、after 来自生产核算，report 不以外部预估分数判断提升。 */
  const before = evaluateLoadout(beforePieces, profile);
  const after = evaluateLoadout(afterPieces, profile);
  const report: LoadoutImprovement = {
    status: 'not-comparable',
    before,
    after,
    delta: null,
    relative: null,
    panelDelta: {},
    changedPieces: after.uids.filter((uid) => !before.uids.includes(uid)).length,
  };
  if (!consistentEvaluationSouls([...beforePieces, ...afterPieces])) {
    after.status = 'invalid';
    after.reasons.push('旧新方案混用了同一实例的不同属性或缺少真实身份');
    return report;
  }
  if (after.status !== 'valid') {
    report.status = 'candidate-rejected';
    return report;
  }
  if (!before.panel || before.score === null) return report;
  for (const key of Object.keys(before.panel) as (keyof PanelStats)[])
    report.panelDelta[key] = after.panel![key] - before.panel[key];
  if (before.status === 'infeasible') {
    report.status = 'requirements-restored';
    return report;
  }
  if (before.status !== 'valid') return report;
  report.delta = after.score! - before.score;
  report.relative = before.score > 0 ? report.delta / before.score : null;
  /** epsilon 只消除浮点运算误差，不用显示位数掩盖真实退步。 */
  const epsilon = 16 * Number.EPSILON * Math.max(1, Math.abs(after.score!), Math.abs(before.score));
  report.status =
    Math.abs(report.delta) <= epsilon ? 'equal' : report.delta > 0 ? 'improved' : 'regressed';
  return report;
}
