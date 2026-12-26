/** @file 8 大只读数据域与 AccountSnapshot 顶层字段、后端分域错误键的单一权威映射表。 */
import type { SyncScopeId } from '@zaiji/game-assets';
import type { AccountSnapshot } from '../types/account-types';

/** 8 个采集域各自管辖的 AccountSnapshot 顶层字段（经 keyof AccountSnapshot 编译期锁死）。 */
export const SNAPSHOT_KEYS_BY_SCOPE = {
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
} as const satisfies Readonly<Record<SyncScopeId, readonly (keyof AccountSnapshot)[]>>;

/** 兼容 v1 旧版快照字段在按域合并时的历史别名映射。 */
export const LEGACY_V1_KEYS_BY_SCOPE: Readonly<Record<SyncScopeId, readonly string[]>> = {
  profile: ['player', 'roles', 'pvp', 'honor'],
  resources: ['currencies', 'fragments'],
  shikigami: ['hunling'],
  souls: ['equips'],
  presets: [],
  realm: [],
  cosmetics: ['skins', 'frames', 'illustrations', 'courtyards'],
  activity: ['monthly_fortune', 'daily_tasks'],
};

/** 8 个采集域各自对应的 Python domain_readers.py / Rust LivePlayer.errors 字典子键映射。 */
export const SCOPE_ERROR_KEYS: Readonly<Record<SyncScopeId, readonly string[]>> = {
  profile: ['avatar', 'collected_hero_ids', 'pvp'],
  resources: ['items'],
  shikigami: ['heroes', 'hunlings'],
  souls: ['souls'],
  presets: ['team_presets', 'team_preset_equipment', 'soul_plans', 'soul_plan_groups'],
  realm: ['realm_cards', 'unclaimed_foster_reward', 'foster_records'],
  cosmetics: ['honors', 'achievements', 'badges'],
  activity: ['activity_calendar'],
};
