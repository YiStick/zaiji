/** @file 横向浏览角色快照，主玩号置顶展示并提供主玩切换、首次引导、资产与历史管理操作。 */
import { useMemo, useState } from 'react';
import { Button } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { useArchives } from '../hooks/useArchives';
import { useProfileCollectionIds } from '../hooks/useProfileCollectionIds';
import { sortSnapshotEntries } from '../model/account-snapshots';
import type { ArchiveRecord } from '../model/archive-model';
import { accountKey } from '../model/archive-model';
import { AccountProfileCard } from './AccountProfileCard';
import { AccountProfileRail } from './AccountProfileRail';
import { ProfileArchiveDialog } from './ProfileArchiveDialog';
import type { ProfileArchiveAction } from './ProfileArchiveDialog';
import '../profile-rail.css';
import '../profile-rail-cards.css';

/** AccountProfiles 的输入与交互契约，各字段保留业务说明。 */
interface AccountProfilesProps {
  /** 当前会话按进程保存的账号快照。 */
  snapshots: Record<number, AccountSnapshot>;
  /** 正在查看的账号对应的进程。 */
  activePid: number | null;
  /** 读取期间避免切换被批量读取的完成状态覆盖。 */
  busy: boolean;
  /** 当前持久化的主玩号稳定身份键（`server_id:short_id`）。 */
  primaryAccountKey?: string | null;
  /** 切换指定稳定身份键的主玩状态；未传入时隐藏主玩号操作与引导。 */
  onTogglePrimaryAccount?: (accountKey: string) => void;
  /** 选择指定账号并进入游戏资产。 */
  openAccount: (pid: number) => void;
  /** 本机历史记录和删除操作。 */
  archive: ReturnType<typeof useArchives>;
  /** 删除指定角色的全部本地历史和卡片。 */
  deleteAccount: (pid: number) => Promise<boolean>;
  /** 打开所选角色的历史资产快照。 */
  viewHistory: (pid: number, snapshot: AccountSnapshot) => void;
}

/**
 * 展示已读取的各角色档案并提供资产与主玩号设置入口。
 * @param props 快照、当前账号、主玩状态和档案操作。
 * @returns 角色档案卡片区域。
 */
export function AccountProfiles({
  snapshots,
  activePid,
  busy,
  primaryAccountKey = null,
  onTogglePrimaryAccount,
  openAccount,
  archive,
  deleteAccount,
  viewHistory,
}: AccountProfilesProps) {
  /** dialog 标明当前打开的角色及操作，历史与管理不占用卡片轨道。 */
  const [dialog, setDialog] = useState<{ pid: number; action: ProfileArchiveAction } | null>(null);
  /** recordsByKey 单遍归组本机历史记录，避免每个角色卡重复线性过滤全部历史。 */
  const recordsByKey = useMemo(() => {
    const grouped = new Map<string, ArchiveRecord[]>();
    for (const record of archive.records) {
      const list = grouped.get(record.accountKey);
      if (list) list.push(record);
      else grouped.set(record.accountKey, [record]);
    }
    return grouped;
  }, [archive.records]);
  /** profiles 按主玩号置顶排序，并为每个角色配对本机历史份数。 */
  const profiles = useMemo(
    () =>
      sortSnapshotEntries(snapshots, primaryAccountKey).map(([pid, snapshot]) => {
        const key = accountKey(snapshot);
        const records = key ? (recordsByKey.get(key) ?? []) : [];
        return { pid: Number(pid), snapshot, key, records };
      }),
    [snapshots, primaryAccountKey, recordsByKey],
  );
  /** identifiedProfiles 为具备稳定身份的可设主玩角色；单账号时提供快捷一键设置按钮。 */
  const identifiedProfiles = profiles.filter(
    (item): item is (typeof profiles)[number] & { key: string } => item.key !== null,
  );
  const showPrimaryGuide = Boolean(
    onTogglePrimaryAccount && !primaryAccountKey && identifiedProfiles.length > 0,
  );
  const singleIdentified = identifiedProfiles.length === 1 ? identifiedProfiles[0] : null;
  /** activeIndex 和 selected 分别确定轨道位置及正在操作的档案。 */
  const activeIndex = profiles.findIndex(({ pid }) => pid === activePid);
  const selected = dialog ? profiles.find(({ pid }) => pid === dialog.pid) : null;
  /** collectionIds 是所有卡片共用的非联动图鉴范围。 */
  const collectionIds = useProfileCollectionIds(
    profiles.some(({ snapshot }) => Array.isArray(snapshot.collected_hero_ids)),
  );
  /** working 在删除档案前等待当前读取及已有持久化操作结束。 */
  const working = busy || archive.pending > 0;

  return (
    <section className="profile-section" aria-label="角色档案">
      {archive.error && (
        <div className="notice error" role="alert">
          {archive.error}
        </div>
      )}
      {showPrimaryGuide && (
        <aside className="profile-primary-guide" aria-label="主玩号设置引导">
          <p className="profile-primary-guide-text">
            已读取角色档案，可点击下方「设为主玩号」或顶栏星标，将常用大号设为启动默认角色。
          </p>
          {singleIdentified && onTogglePrimaryAccount && (
            <Button
              size="sm"
              variant="secondary"
              className="outline profile-primary-guide-action"
              disabled={busy}
              onClick={() => onTogglePrimaryAccount(singleIdentified.key)}
            >
              将「{singleIdentified.snapshot.name || '当前角色'}」设为主玩号
            </Button>
          )}
        </aside>
      )}
      <AccountProfileRail count={profiles.length} activeIndex={activeIndex}>
        {profiles.map(({ pid, snapshot, key, records }) => (
          <AccountProfileCard
            key={pid}
            snapshot={snapshot}
            collectionIds={collectionIds}
            active={pid === activePid}
            primary={Boolean(primaryAccountKey && key === primaryAccountKey)}
            showPrimaryAction={Boolean(onTogglePrimaryAccount)}
            primaryDisabled={!key || busy}
            onTogglePrimary={
              onTogglePrimaryAccount && key ? () => onTogglePrimaryAccount(key) : undefined
            }
            busy={busy}
            onOpen={() => openAccount(pid)}
          >
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              disabled={!key || busy}
              onClick={() => setDialog({ pid, action: 'history' })}
            >
              历史 {records.length} 份
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="outline profile-more-button"
              aria-label={`${snapshot.name || '未识别角色'}的更多档案操作`}
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => setDialog({ pid, action: 'more' })}
            >
              <span aria-hidden="true">⋯</span>
            </Button>
          </AccountProfileCard>
        ))}
      </AccountProfileRail>
      {dialog && selected && (
        <ProfileArchiveDialog
          roleName={selected.snapshot.name || '未识别角色'}
          records={selected.records}
          identified={Boolean(selected.key)}
          action={dialog.action}
          busy={working}
          onClose={() => setDialog(null)}
          onAction={(action) => setDialog({ pid: selected.pid, action })}
          onView={(snapshot) => viewHistory(selected.pid, snapshot)}
          onDelete={() => deleteAccount(selected.pid)}
          removeHistory={archive.remove}
        />
      )}
    </section>
  );
}
