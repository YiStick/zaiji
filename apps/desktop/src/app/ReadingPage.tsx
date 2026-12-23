/** @file 数据档案页（2.0 utility 骨架）：集成横向角色清单、8 域局部刷新、多号对比与快照 JSON 导入导出。 */
import { useMemo } from 'react';
import { Button, EmptyState, NoticeBanner, UiIcon } from '@zaiji/ui';
import { AccountArchive20Toolbar } from '../features/account-read/components/AccountArchive20Toolbar';
import { AccountProfiles } from '../features/account-read/components/AccountProfiles';
import type { AccountReadState } from '../features/account-read/overview';
import '../features/account-read/account-archive.css';
import '../features/account-read/styles/account-archive-20.css';
import { PageFrame } from '../shared/components/PageFrame';
import type { RoleIdentity } from '../shared/identity/role-identity';
import { originalServerId } from '../shared/identity/role-identity';
import { pageDefinitions } from '../shared/page-definitions';

/** 读取页所需的共享状态与导航操作。 */
interface ReadingPageProps {
  /** 当前账号读取状态。 */ account: AccountReadState;
  /** 已核实的角色身份。 */ knownRoles: RoleIdentity[];
  /** 打开游戏资产。 */ openAssets: () => void;
  /** 打开读取弹框并立即检测。 */ onDetectClients: () => void;
}

/** 展示本机角色档案。@param props 共享账号与导航。@returns 数据档案工作区。 */
export function ReadingPage({
  account,
  knownRoles,
  openAssets,
  onDetectClients,
}: ReadingPageProps) {
  /** 快照选择及忙碌状态与整个应用共用。 */
  const { busy, snapshots, activePid, selectAccount, archive } = account;
  /** 仅补充同一角色已实测的原区服，不改写资产、读取时间或历史身份键。 */
  const profileSnapshots = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(snapshots).map(([pid, snapshot]) => [
          pid,
          { ...snapshot, old_server_id: originalServerId(snapshot, knownRoles) },
        ]),
      ),
    [snapshots, knownRoles],
  );
  /** hasProfiles 区分无档案和已恢复的档案，不以读取状态覆盖现有卡片。 */
  const hasProfiles = Object.keys(profileSnapshots).length > 0;
  return (
    <PageFrame
      page={pageDefinitions.reading}
      skeleton="utility"
      headerVariant="integrated"
      className="archive-page"
      actions={
        <Button
          size="sm"
          variant="primary"
          className="archive-detect"
          aria-haspopup="dialog"
          leadingIcon={<UiIcon name="search" size="xs" />}
          onClick={onDetectClients}
        >
          检测游戏客户端
        </Button>
      }
    >
      <AccountArchive20Toolbar
        account={account}
        snapshots={profileSnapshots}
        onDetectClients={onDetectClients}
      />
      {archive.error && !hasProfiles && <NoticeBanner tone="danger">{archive.error}</NoticeBanner>}
      {hasProfiles && (
        <AccountProfiles
          snapshots={profileSnapshots}
          {...{ activePid, busy }}
          primaryAccountKey={account.primaryAccountKey}
          onTogglePrimaryAccount={account.togglePrimaryAccount}
          archive={archive}
          deleteAccount={account.deleteAccount}
          viewHistory={(pid, snapshot) => {
            account.selectHistory(pid, snapshot);
            openAssets();
          }}
          openAccount={(pid) => {
            selectAccount(pid);
            openAssets();
          }}
        />
      )}
      {!hasProfiles && archive.loaded && (
        <EmptyState
          icon="folder"
          title="暂无角色档案"
          description="登录游戏后，点击右上角「检测游戏客户端」读取角色。"
        />
      )}
      {!hasProfiles && !archive.loaded && (
        <NoticeBanner tone="info">正在恢复角色档案…</NoticeBanner>
      )}
    </PageFrame>
  );
}
