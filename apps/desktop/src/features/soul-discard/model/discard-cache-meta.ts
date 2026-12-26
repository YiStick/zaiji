/** @file 满级整理缓存所需的纯模型辅助：账号键、快照轻量指纹、规则签名与时间格式化。 */
import { resolveCacheAccountKey } from '../../../shared/identity/account-key';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { compactPresetForStorage } from './rule-preset-compact';
import type { SoulRulePreset } from './rule-preset-types';

/** 单账号快照采集时间与轻量指纹，用于判定快照是否变更。 */
export interface DiscardSnapshotMeta {
  readonly capturedAt: string;
  readonly snapshotSignature: string;
}

/**
 * 为当前角色快照生成稳定账号键，复用共享身份键规则隔离不同角色的整理结果。
 * @param snapshot 角色快照。
 * @returns 稳定账号键字符串（标准形态为 `server_id:short_id`）。
 */
export function buildDiscardAccountKey(snapshot: AccountSnapshot | null | undefined): string {
  return resolveCacheAccountKey(snapshot);
}

/**
 * 提取快照采集时间与轻量御魂摘要指纹，兼顾刷新时间与同秒内容变化检测。
 * @param snapshot 角色快照。
 * @returns 快照元信息。
 */
export function buildDiscardSnapshotMeta(snapshot: AccountSnapshot): DiscardSnapshotMeta {
  const capturedAt = typeof snapshot.captured_at === 'string' ? snapshot.captured_at : '';
  const souls = Array.isArray(snapshot.souls) ? snapshot.souls : null;
  if (!souls) return { capturedAt, snapshotSignature: `${capturedAt}|no-souls` };
  let fullCount = 0;
  let planCount = 0;
  let rollMissing = 0;
  let lockCount = 0;
  for (const soul of souls) {
    if (soul.strongLevel === 15) fullCount += 1;
    if (soul.inPlan === true) planCount += 1;
    if (!Array.isArray(soul.randomAttrRolls)) rollMissing += 1;
    if (soul.lock === true) lockCount += 1;
  }
  const firstUid = String(souls[0]?.uid ?? '');
  const lastUid = String(souls[souls.length - 1]?.uid ?? '');
  const sig = [
    capturedAt,
    souls.length,
    fullCount,
    planCount,
    rollMissing,
    lockCount,
    firstUid,
    lastUid,
  ].join('|');
  return { capturedAt, snapshotSignature: sig };
}

/** 规则评估引擎口径修订标识：引擎默认口径变化时自动令旧版缓存失效。 */
const DISCARD_ENGINE_REVISION = 'v2-speed-effective-1';

/**
 * 计算规则预设的稳定内容签名（基于紧凑差量结构与引擎口径版本），用于检测档位切换、细则调整或引擎口径更新。
 * @param preset 当前规则预设。
 * @returns 预设签名字符串。
 */
export function buildDiscardPresetSignature(preset: SoulRulePreset): string {
  return `${DISCARD_ENGINE_REVISION}|${JSON.stringify(compactPresetForStorage(preset))}`;
}

/** 格式化缓存分析时间为本地简洁时钟字符串（HH:mm:ss）。@param timestamp 毫秒时间戳。@returns 时间文本。 */
export function formatDiscardAnalyzedTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
