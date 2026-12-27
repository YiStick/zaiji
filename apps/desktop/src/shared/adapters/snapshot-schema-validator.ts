/** @file 角色快照深层结构校验器：拦截畸形集合/标量类型导致页面白屏，严守诚实四态（缺失保持 undefined/null）。 */
import type { AccountSnapshot } from '../types/account-types';
import { validateSnapshotCollectionElements } from './snapshot-item-validators';

const OBJECT_ARRAY_FIELDS = [
  'heroes',
  'souls',
  'equips',
  'items',
  'hunlings',
  'realm_cards',
  'achievements',
  'badges',
  'soul_plans',
  'soul_plan_groups',
  'activity_calendar',
] as const;

const FINITE_NUMBER_FIELDS = [
  'level',
  'signTotal',
  'gracefulScore',
  'pvpScore',
  'avatar_frame_id',
  'avatar_frame_item_id',
] as const;

const STRING_FIELDS = ['name', 'avatar_url', 'captured_at'] as const;

const ID_SCALAR_FIELDS = ['server_id', 'old_server_id', 'short_id'] as const;

const PLAIN_OBJECT_FIELDS = ['unclaimed_foster_reward', 'monthly_fortune', 'player'] as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertObjectArray(value: unknown, fieldName: string): void {
  if (!Array.isArray(value)) {
    throw new Error(`快照字段「${fieldName}」格式无效：预期为数组。`);
  }
  for (let i = 0; i < value.length; i++) {
    if (!isPlainRecord(value[i])) {
      throw new Error(`快照字段「${fieldName}」第 ${i + 1} 项无效：预期为对象。`);
    }
  }
}

/**
 * 深层校验角色快照对象的所有顶层标量、对象数组与复合结构字段；
 * 保留 `undefined` / `null` 诚实四态，任何非法类型直接抛出可读中文错误。
 * @param raw 待校验的快照键值对象。
 * @returns 校验通过的干净快照副本。
 */
export function validateSnapshotFields(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };

  for (const field of STRING_FIELDS) {
    const val = out[field];
    if (val !== undefined && val !== null && typeof val !== 'string') {
      throw new Error(`快照字段「${field}」格式无效：预期为字符串。`);
    }
  }

  for (const field of FINITE_NUMBER_FIELDS) {
    const val = out[field];
    if (val !== undefined && val !== null && (typeof val !== 'number' || !Number.isFinite(val))) {
      throw new Error(`快照字段「${field}」格式无效：预期为有限数字。`);
    }
  }

  for (const field of ID_SCALAR_FIELDS) {
    const val = out[field];
    if (val !== undefined && val !== null) {
      const ok = (typeof val === 'number' && Number.isFinite(val)) || typeof val === 'string';
      if (!ok) {
        throw new Error(`快照字段「${field}」格式无效：预期为数字或字符串。`);
      }
    }
  }

  for (const field of OBJECT_ARRAY_FIELDS) {
    const val = out[field];
    if (val !== undefined && val !== null) {
      assertObjectArray(val, field);
    }
  }
  validateSnapshotCollectionElements(out);

  if (out.collected_hero_ids !== undefined && out.collected_hero_ids !== null) {
    if (!Array.isArray(out.collected_hero_ids)) {
      throw new Error('快照字段「collected_hero_ids」格式无效：预期为数组。');
    }
    for (let i = 0; i < out.collected_hero_ids.length; i++) {
      const id = out.collected_hero_ids[i];
      const ok = (typeof id === 'number' && Number.isFinite(id)) || typeof id === 'string';
      if (!ok) {
        throw new Error(`快照字段「collected_hero_ids」第 ${i + 1} 项必须是编号或文本。`);
      }
    }
  }

  if (out.team_presets !== undefined && out.team_presets !== null) {
    if (!isPlainRecord(out.team_presets)) {
      throw new Error('快照字段「team_presets」格式无效：预期为对象。');
    }
    if (out.team_presets.teams !== undefined && out.team_presets.teams !== null) {
      assertObjectArray(out.team_presets.teams, 'team_presets.teams');
    }
    if (out.team_presets.groups !== undefined && out.team_presets.groups !== null) {
      assertObjectArray(out.team_presets.groups, 'team_presets.groups');
    }
  }

  if (out.foster_records !== undefined && out.foster_records !== null) {
    if (!isPlainRecord(out.foster_records)) {
      throw new Error('快照字段「foster_records」格式无效：预期为对象。');
    }
    if (out.foster_records.my !== undefined && out.foster_records.my !== null) {
      assertObjectArray(out.foster_records.my, 'foster_records.my');
    }
    if (out.foster_records.friend !== undefined && out.foster_records.friend !== null) {
      assertObjectArray(out.foster_records.friend, 'foster_records.friend');
    }
  }

  for (const field of PLAIN_OBJECT_FIELDS) {
    const val = out[field];
    if (val !== undefined && val !== null && !isPlainRecord(val)) {
      throw new Error(`快照字段「${field}」格式无效：预期为对象。`);
    }
  }

  if (out.errors !== undefined && out.errors !== null) {
    if (!isPlainRecord(out.errors)) {
      throw new Error('快照字段「errors」格式无效：预期为对象。');
    }
    const cleanErrors: Record<string, string> = {};
    for (const [k, v] of Object.entries(out.errors)) {
      if (typeof v !== 'string') {
        throw new Error(`快照字段「errors.${k}」格式无效：预期为错误文本。`);
      }
      cleanErrors[k] = v;
    }
    out.errors = cleanErrors;
  }

  return out;
}

/**
 * 校验从本地 IndexedDB 读回的历史归档快照；若存量记录已损坏则返回 `null` 安全跳过，防止致死页面渲染。
 * @param raw IndexedDB 中保存的快照对象。
 * @returns 合法快照或 `null`。
 */
export function sanitizeStoredArchiveSnapshot(raw: unknown): AccountSnapshot | null {
  if (!isPlainRecord(raw)) return null;
  try {
    return validateSnapshotFields(raw) as AccountSnapshot;
  } catch {
    return null;
  }
}
