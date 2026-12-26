/** @file 多账号横向对比纯规则模型：诚实区分已读取、未读取与读取失败四态。 */
import type { AccountCompareRow } from '@zaiji/game-assets';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { profileResourceAmount } from './profile-resources';

type CompareCell = AccountCompareRow['valuesByAccount'][string];

function toHonestCell(value: number | null | undefined, failedError?: string): CompareCell {
  if (failedError) return { state: 'failed' };
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { state: 'ready', value };
  }
  return { state: 'unread' };
}

/** 从多份角色快照提取诚实四态对比行（绝不将未读取伪造为 0）。 */
export function buildAccountCompareModel(snapshots: Record<string, AccountSnapshot>): {
  readonly accounts: readonly { readonly id: string; readonly name: string }[];
  readonly rows: readonly AccountCompareRow[];
} {
  const entries = Object.entries(snapshots);
  const accounts = entries.map(([pid, snap]) => ({
    id: pid,
    name: snap.name || `角色 ${pid}`,
  }));

  const metricDefs: readonly {
    readonly label: string;
    readonly resolve: (snap: AccountSnapshot) => CompareCell;
  }[] = [
    {
      label: '斗技积分',
      resolve: (snap) => toHonestCell(snap.pvpScore, snap.errors?.pvp),
    },
    {
      label: '勾玉余额',
      resolve: (snap) => toHonestCell(profileResourceAmount(snap, 900002), snap.errors?.items),
    },
    {
      label: '体力储备',
      resolve: (snap) => toHonestCell(profileResourceAmount(snap, 900003), snap.errors?.items),
    },
    {
      label: '满级御魂 (+15)',
      resolve: (snap) => {
        if (snap.errors?.souls) return { state: 'failed' };
        if (!Array.isArray(snap.souls)) return { state: 'unread' };
        if (
          snap.souls.length > 0 &&
          !snap.souls.some(
            (s) => typeof s.strongLevel === 'number' && Number.isFinite(s.strongLevel),
          )
        ) {
          return { state: 'unread' };
        }
        return {
          state: 'ready',
          value: snap.souls.filter((s) => s.strongLevel === 15).length,
        };
      },
    },
    {
      label: '已收录式神种类',
      resolve: (snap) => {
        if (snap.errors?.collected_hero_ids) return { state: 'failed' };
        if (!Array.isArray(snap.collected_hero_ids)) return { state: 'unread' };
        return { state: 'ready', value: snap.collected_hero_ids.length };
      },
    },
  ];

  const rows: AccountCompareRow[] = metricDefs.map((def) => ({
    metricLabel: def.label,
    valuesByAccount: Object.fromEntries(entries.map(([pid, snap]) => [pid, def.resolve(snap)])),
  }));

  return { accounts, rows };
}
