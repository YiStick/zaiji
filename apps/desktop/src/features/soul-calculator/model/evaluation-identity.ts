/** @file 保留真实实例身份，检查跨候选的同编号数据冲突，避免混用快照。 */
import type { SoulRecord } from '../../../shared/types/account-types';

/** 规范化实例身份。@param value 游戏实例号。@returns 无损字符串；缺失或不安全数字返回空。 */
export function evaluationUid(value: unknown): string | null {
  if (typeof value === 'number')
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  return typeof value === 'string' && value.length > 0 && value.trim() === value ? value : null;
}

/**
 * 对影响面板的字段产生稳定签名，不把属性相同的不同实例合并。
 * @param soul 原始御魂。
 * @returns 可用于判断同一实例是否来自一致数据的字符串。
 */
export function evaluationSoulSignature(soul: SoulRecord): string {
  /** 固定属性键顺序。@param value 原始主副属性。@returns 稳定条目或缺失值。 */
  const attrs = (value: SoulRecord['baseAttrs']) =>
    value && Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify([
    soul.equipId,
    String(soul.suitId),
    soul.strongLevel,
    soul.singleAttr ?? null,
    attrs(soul.baseAttrs),
    attrs(soul.randomAttrs),
  ]);
}

/** 检查同快照中同一实例的数据。@param souls 一个或多个方案的原始御魂。@returns 是否无身份或属性冲突。 */
export function consistentEvaluationSouls(souls: SoulRecord[]): boolean {
  /** signatures 按真实实例记录面板字段。 */
  const signatures = new Map<string, string>();
  for (const soul of souls) {
    /** uid 与 signature 将真实身份和面板事实绑定，拒绝同号不同值。 */
    const uid = evaluationUid(soul.uid);
    if (uid === null) return false;
    const signature = evaluationSoulSignature(soul);
    if (signatures.has(uid) && signatures.get(uid) !== signature) return false;
    signatures.set(uid, signature);
  }
  return true;
}
