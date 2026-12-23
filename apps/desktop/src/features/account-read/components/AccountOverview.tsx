/** @file 展示当前角色的只读资料；角色切换统一由应用顶栏负责。 */
import { AccountRoleAvatar } from '@zaiji/game-assets';
import { CopyText } from '@zaiji/ui';
import { formatRoleServer } from '../../../shared/catalog/servers';
import { resolveRoleAvatarFrameUrl } from '../../../shared/identity/role-avatar';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** AccountOverview 的输入与交互契约，各字段保留业务说明。 */
interface AccountOverviewProps {
  /** 当前查看的账号数据。 */
  data: AccountSnapshot;
}

/**
 * 展示当前账号的基础信息。
 * @param props 当前查看的快照。
 * @returns 账号概览栏。
 */
export function AccountOverview({ data }: AccountOverviewProps) {
  return (
    <section className="account-strip">
      <AccountRoleAvatar
        name={data.name}
        avatarUrl={data.avatar_url}
        frameUrl={resolveRoleAvatarFrameUrl(data)}
        size="md"
        className="account-overview-avatar"
      />
      <div className="account-name">
        <div className="account-context-label">当前账号</div>
        <strong>{data.name ?? '未识别'}</strong>
        <span>等级 {data.level ?? '—'}</span>
      </div>
      <div className="account-meta">
        <span>
          区服 <b>{formatRoleServer(data.server_id, data.old_server_id)}</b>
        </span>
        <span>
          角色编号{' '}
          {data.short_id != null && String(data.short_id) !== '' ? (
            <CopyText value={String(data.short_id)} label="角色编号" />
          ) : (
            <b className="z-num">—</b>
          )}
        </span>
        <span>
          累计签到 <b>{data.signTotal == null ? '未读取' : `${data.signTotal} 天`}</b>
        </span>
        <span>
          读取时间{' '}
          <b>{data.captured_at ? new Date(data.captured_at).toLocaleString('zh-CN') : '未知'}</b>
        </span>
      </div>
      <span className="read-badge">● 已读取</span>
    </section>
  );
}
