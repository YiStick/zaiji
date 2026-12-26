/** @file 共用满级库存输入校验，只跳过方案，不计算废弃的旧版 v1 评分或比较组字符串。 */
import {
  assistSuitNames,
  bossSuitNames,
  suitNameById,
} from '../../../shared/catalog/soul-suit-index';
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { soulPosition, soulStar } from '../../souls/souls';
import type { DiscardRow } from './discard-types';
import { soulUid, presetProtection } from './preset-protection';
import { structureScoreIssue, validAttributes } from './structure-score';
import { savedSoulPlanUids } from './saved-soul-plans';
import { discardInnateBonus } from './soul-kind';

/** 六个号位允许的主属性属于固定规则；使用 Set 供 O(1) 校验。 */
const allowedMainBySlot: Readonly<Record<number, ReadonlySet<string>>> = {
  1: new Set(['attackAdditionVal']),
  2: new Set([
    'attackAdditionRate',
    'maxHpAdditionRate',
    'defenseAdditionRate',
    'speedAdditionVal',
  ]),
  3: new Set(['defenseAdditionVal']),
  4: new Set([
    'attackAdditionRate',
    'maxHpAdditionRate',
    'defenseAdditionRate',
    'debuffEnhance',
    'debuffResist',
  ]),
  5: new Set(['maxHpAdditionVal']),
  6: new Set([
    'attackAdditionRate',
    'maxHpAdditionRate',
    'defenseAdditionRate',
    'critRateAdditionVal',
    'critPowerAdditionVal',
  ]),
};

/** 校验六星御魂的号位与唯一主属性是否合法（零 JSON.stringify 分配）。 */
function hasValidSixStarMain(
  soul: SoulRecord,
  position: number | null,
  star: number | null,
): boolean {
  const main = soul.baseAttrs;
  if (!position || star !== 6 || !validAttributes(main)) return false;
  const keys = Object.keys(main);
  return keys.length === 1 && Boolean(allowedMainBySlot[position]?.has(keys[0]));
}

/** 初筛单件。@param soul 实例。@param index 显示序号。@returns 校验完成的基础条目。 */
function initialRow(soul: SoulRecord, index: number): DiscardRow {
  const suitKey = String(soul.suitId);
  const name = Object.hasOwn(suitNameById, suitKey) ? suitNameById[suitKey] : null;
  const position = soulPosition(soul.equipId);
  const star = soulStar(soul.equipId);
  const validMain = hasValidSixStarMain(soul, position, star);
  const reasons: string[] = [];
  const missing: string[] = [];
  const unsupported =
    typeof soul.equipId === 'number' &&
    Number.isSafeInteger(soul.equipId) &&
    soul.equipId > 0 &&
    (position === null || (star ?? 6) < 6);
  const assist = name !== null && assistSuitNames.has(name);
  const uid = soulUid(soul.uid);
  const scoreIssue = structureScoreIssue(soul);
  if (!name || (!validMain && !unsupported) || !uid)
    missing.push('身份、星级、套装或主属性资料不足');
  if (typeof soul.inPlan !== 'boolean') missing.push('游戏御魂方案占用未读取，请重新读取角色');
  if (scoreIssue) missing.push(scoreIssue);
  if (name && !bossSuitNames.has(name) && soul.singleAttr != null && soul.singleAttr !== 0)
    missing.push('固有属性与普通御魂资料不符');
  if (unsupported) reasons.push('低星或特殊编号御魂不套用六星标准，本次保留');
  if (assist) reasons.push('助势六件套尚未纳入此满级标准，先保留');
  if (discardInnateBonus(soul) === null) missing.push('首领固有属性未读取或无法识别，请重新读取');
  const status = unsupported
    ? !uid || typeof soul.inPlan !== 'boolean'
      ? 'needs-data'
      : 'protected'
    : missing.length
      ? 'needs-data'
      : reasons.length
        ? 'protected'
        : 'keep';
  return {
    soul,
    order: index + 1,
    uid: uid ?? `未读取-${index + 1}`,
    group: null,
    scores: null,
    scoreIssue,
    status,
    reasons: [...reasons, ...missing],
  };
}

/** 校验当前满级库存，保留原对象关联。@param snapshot 当前读取快照。@returns 基础校验条目。 */
export function prepareDiscardRows(snapshot: AccountSnapshot): DiscardRow[] {
  const planned = savedSoulPlanUids(snapshot);
  const souls = snapshot.souls ?? [];
  const rows: DiscardRow[] = [];
  /** seen、duplicates 在同趟遍历中核验全库存身份，避免重复扫描整个库存。 */
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (let i = 0; i < souls.length; i++) {
    const soul = souls[i];
    const uid = soulUid(soul.uid);
    if (uid === null || seen.has(uid)) duplicates.add(uid ?? '');
    if (uid !== null) seen.add(uid);
    if (soul.strongLevel === 15 && !planned.has(uid ?? '')) {
      rows.push(initialRow(soul, rows.length));
    }
  }
  const presets = presetProtection(snapshot);
  const hasBlankDup = duplicates.has('');
  const presetReasons = presets.reasons.length > 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (hasBlankDup || duplicates.has(row.uid)) {
      row.status = 'needs-data';
      row.reasons.push('库存实例编号缺失或重复，阻断清理');
    }
    const isLowStarProtected = row.reasons.some((r) => r.includes('低星或特殊编号'));
    if (
      (presets.invalid || (presetReasons && typeof row.soul.inPlan !== 'boolean')) &&
      !isLowStarProtected
    ) {
      row.status = 'needs-data';
      row.reasons.push(presets.invalid ? '预设资料损坏，请重新读取角色' : '预设用途覆盖不足');
    }
  }
  return rows;
}
