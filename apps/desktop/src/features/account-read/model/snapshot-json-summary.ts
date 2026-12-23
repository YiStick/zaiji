/** @file 角色快照分域序列化与 O(1) 轻量摘要模型（避免大快照全量文本渲染卡顿）。 */
import type { SyncScopeId } from '@zaiji/game-assets';
import type { MigratedSnapshotEnvelope } from '../../../shared/adapters/snapshot-v1-migrator';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** 8 个数据域与 AccountSnapshot 顶层字段映射表。 */
export const SNAPSHOT_KEYS_BY_SCOPE: Readonly<
  Record<SyncScopeId, readonly (keyof AccountSnapshot)[]>
> = {
  profile: [
    'name',
    'avatar_url',
    'avatar_frame_id',
    'avatar_frame_item_id',
    'level',
    'server_id',
    'old_server_id',
    'short_id',
    'signTotal',
    'gracefulScore',
    'pvpScore',
    'collected_hero_ids',
  ],
  resources: ['items'],
  shikigami: ['heroes', 'hunlings'],
  souls: ['souls'],
  presets: ['team_presets', 'soul_plans', 'soul_plan_groups'],
  realm: ['realm_cards', 'unclaimed_foster_reward', 'foster_records'],
  cosmetics: ['achievements', 'badges'],
  activity: ['activity_calendar'],
};

/** 导出/导入弹窗中展示的 O(1) 轻量快照摘要，未包含或未读取的条目以 null 诚实表达。 */
export interface SnapshotSummaryInfo {
  /** 角色名（缺失时为「未命名角色」）。 */
  readonly roleName: string;
  /** 快照采集时间（缺失时为「未记录」）。 */
  readonly capturedAt: string;
  /** 包含的数据域数量。 */
  readonly scopeCount: number;
  /** 式神条目数；未勾选该域或未读取时为 null。 */
  readonly heroCount: number | null;
  /** 御魂条目数；未勾选该域或未读取时为 null。 */
  readonly soulCount: number | null;
  /** 结界卡条目数；未勾选该域或未读取时为 null。 */
  readonly realmCardCount: number | null;
  /** 队伍预设与御魂方案总数；未勾选该域或未读取时为 null。 */
  readonly planCount: number | null;
}

/** 校验通过后的待导入文件摘要。 */
export interface ImportedSnapshotSummary extends SnapshotSummaryInfo {
  /** 源快照协议版本（v1 或 v2）。 */
  readonly sourceVersion: 1 | 2;
  /** 覆盖的数据域清单。 */
  readonly scopes: readonly SyncScopeId[];
}

/**
 * 按需构造整份或指定域的 v2 快照 JSON 文本（仅在用户点击导出时调用）。
 * @param snapshot 当前角色快照对象。
 * @param scopes 勾选导出的数据域列表。
 * @returns 格式化后的 v2 快照 JSON 字符串。
 */
export function buildScopedSnapshotExportJson(
  snapshot: AccountSnapshot,
  scopes: readonly SyncScopeId[],
): string {
  const picked: Record<string, unknown> = {
    name: snapshot.name ?? null,
    server_id: snapshot.server_id ?? null,
    short_id: snapshot.short_id ?? null,
    captured_at: snapshot.captured_at ?? new Date().toISOString(),
  };
  for (const scope of scopes) {
    for (const field of SNAPSHOT_KEYS_BY_SCOPE[scope]) {
      if (snapshot[field] !== undefined) {
        picked[field] = snapshot[field];
      }
    }
  }
  return JSON.stringify(
    {
      schemaVersion: 2,
      scopes,
      exportedAt: new Date().toISOString(),
      snapshot: picked,
    },
    null,
    2,
  );
}

/** 安全读取未知数组字段的长度，非数组返回 null（不将缺失伪造为 0）。 */
function readArrayLength(value: unknown): number | null {
  return Array.isArray(value) ? value.length : null;
}

/** 统计快照中的队伍预设与御魂方案总数，两者皆未读取时返回 null。 */
function countSnapshotPlans(record: Record<string, unknown>): number | null {
  const teamPresets = record.team_presets;
  const teamCount =
    typeof teamPresets === 'object' && teamPresets !== null && !Array.isArray(teamPresets)
      ? readArrayLength((teamPresets as Record<string, unknown>).teams)
      : null;
  const soulPlanCount = readArrayLength(record.soul_plans);
  if (teamCount === null && soulPlanCount === null) return null;
  return (teamCount ?? 0) + (soulPlanCount ?? 0);
}

/**
 * 基于已勾选数据域以 O(1) 复杂度生成导出摘要，不触发 JSON.stringify。
 * @param snapshot 当前角色快照。
 * @param scopes 已勾选导出的数据域列表。
 * @returns 轻量摘要数据。
 */
export function buildSnapshotExportSummary(
  snapshot: AccountSnapshot,
  scopes: readonly SyncScopeId[],
): SnapshotSummaryInfo {
  const scopeSet = new Set<SyncScopeId>(scopes);
  const record = snapshot as Record<string, unknown>;
  const roleName =
    typeof snapshot.name === 'string' && snapshot.name.trim() ? snapshot.name.trim() : '未命名角色';
  const capturedAt =
    typeof snapshot.captured_at === 'string' && snapshot.captured_at.trim()
      ? snapshot.captured_at.trim()
      : '未记录';
  return {
    roleName,
    capturedAt,
    scopeCount: scopes.length,
    heroCount: scopeSet.has('shikigami') ? readArrayLength(record.heroes) : null,
    soulCount: scopeSet.has('souls') ? readArrayLength(record.souls) : null,
    realmCardCount: scopeSet.has('realm') ? readArrayLength(record.realm_cards) : null,
    planCount: scopeSet.has('presets') ? countSnapshotPlans(record) : null,
  };
}

/**
 * 从迁移校验通过的快照信封中提取导入预览摘要。
 * @param envelope 经 migrateSnapshotPayload 校验后的标准 v2 快照信封。
 * @returns 供导入确认卡片展示的轻量摘要。
 */
export function summarizeImportedPayload(
  envelope: MigratedSnapshotEnvelope,
): ImportedSnapshotSummary {
  const snap = envelope.snapshot;
  const rawPlayer =
    typeof snap.player === 'object' && snap.player !== null && !Array.isArray(snap.player)
      ? (snap.player as Record<string, unknown>)
      : null;
  const rawName = typeof snap.name === 'string' ? snap.name : rawPlayer?.name;
  const roleName = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : '未命名角色';
  const rawTime =
    typeof snap.captured_at === 'string' && snap.captured_at.trim()
      ? snap.captured_at.trim()
      : envelope.exportedAt;
  const soulsLen = readArrayLength(snap.souls) ?? readArrayLength(snap.equips);
  return {
    sourceVersion: envelope.migratedFromVersion,
    scopes: envelope.scopes,
    roleName,
    capturedAt: rawTime || '未记录',
    scopeCount: envelope.scopes.length,
    heroCount: readArrayLength(snap.heroes),
    soulCount: soulsLen,
    realmCardCount: readArrayLength(snap.realm_cards),
    planCount: countSnapshotPlans(snap),
  };
}

/**
 * 将字节数格式化为易读的文件大小文本。
 * @param bytes 字节数。
 * @returns 如 `18.5 KB` 或 `2.14 MB`。
 */
export function formatSnapshotByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 将条目数格式化为诚实展示文本（区分真实 0 与未包含/未读取）。
 * @param count 条目数或 null。
 * @param included 该域是否处于勾选状态。
 * @returns 面向用户的诚实数量文案。
 */
export function formatSummaryCount(count: number | null, included = true): string {
  if (!included) return '未勾选';
  if (count === null) return '未读取';
  return String(count);
}
