/** @file 1.0 历史快照与分域导出 JSON 安全迁移器（严守 unknown 校验与四态诚实数值）。 */
import type { SyncScopeId } from '@zaiji/game-assets';
import { EIGHT_SYNC_SCOPES } from '@zaiji/game-assets';
import { validateSnapshotFields } from './snapshot-schema-validator';

/** 标准化的 2.0 角色快照封装信封。 */
export interface MigratedSnapshotEnvelope {
  readonly schemaVersion: 2;
  readonly migratedFromVersion: 1 | 2;
  readonly scopes: readonly SyncScopeId[];
  readonly exportedAt: string;
  readonly snapshot: Record<string, unknown>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验真实有限数字；缺失或 null 保持为 null，绝不把未读取伪造为 0。 */
export function normalizeHonestNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return null;
}

/**
 * 将未知外部 JSON（v1 裸快照或 v2 带信封快照）安全迁移为标准 v2 快照信封。
 * @param raw 外部导入或旧版持久化的未知 JSON 值。
 * @returns 校验通过的 v2 快照信封；结构损坏时抛出明确中文错误。
 */
export function migrateSnapshotPayload(raw: unknown): MigratedSnapshotEnvelope {
  if (!isPlainObject(raw)) {
    throw new Error('快照文件格式无效：根节点必须是对象。');
  }

  if (raw.schemaVersion === 2 && isPlainObject(raw.snapshot)) {
    const validIds = new Set<string>(EIGHT_SYNC_SCOPES.map((s) => s.id));
    const scopes = Array.isArray(raw.scopes)
      ? raw.scopes.filter((id): id is SyncScopeId => typeof id === 'string' && validIds.has(id))
      : EIGHT_SYNC_SCOPES.map((s) => s.id);
    return {
      schemaVersion: 2,
      migratedFromVersion: 2,
      scopes: scopes.length > 0 ? scopes : EIGHT_SYNC_SCOPES.map((s) => s.id),
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
      snapshot: validateSnapshotFields(raw.snapshot),
    };
  }

  // 兼容 v1 裸快照（直接包含 player / heroes / souls / currencies 等字段）。
  const hasKnownDomain =
    'player' in raw || 'heroes' in raw || 'souls' in raw || 'equips' in raw || 'currencies' in raw;
  if (!hasKnownDomain) {
    throw new Error('无法识别的快照结构：缺少角色、式神或御魂核心字段。');
  }

  const normalized: Record<string, unknown> = { ...raw };
  if (isPlainObject(normalized.currencies)) {
    const curOut: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(normalized.currencies)) {
      curOut[k] = normalizeHonestNumber(v);
    }
    normalized.currencies = curOut;
  }

  return {
    schemaVersion: 2,
    migratedFromVersion: 1,
    scopes: EIGHT_SYNC_SCOPES.map((s) => s.id),
    exportedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    snapshot: validateSnapshotFields(normalized),
  };
}
