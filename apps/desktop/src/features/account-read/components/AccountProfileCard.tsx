/** @file 展示单个账号的角色档案及已验证的资产摘要，复用 @zaiji/ui Badge 与 Button。 */
import { memo, useMemo, type ReactNode } from 'react';
import { Badge, Button, CopyText } from '@zaiji/ui';
import { formatRoleServer } from '../../../shared/catalog/servers';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { splitCharacters } from '../../characters/characters';
import { profileCollection } from '../model/profile-collection';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfileResources } from './ProfileResources';
import '../profile-identity.css';

/** AccountProfileCard 的输入与交互契约，各字段保留业务说明。 */
interface AccountProfileCardProps {
  /** 当前角色最近一次读取的快照。 */
  snapshot: AccountSnapshot;
  /** 角色档案页最新的非联动式神范围，独立预览使用内置范围。 */
  collectionIds?: ReadonlySet<string>;
  /** 是否为当前选中的角色。 */
  active: boolean;
  /** 是否已设为全局唯一主玩号。 */
  primary?: boolean;
  /** 是否在卡片顶部展示主玩号切换按钮。 */
  showPrimaryAction?: boolean;
  /** 缺少稳定身份或读取中时禁用主玩号切换。 */
  primaryDisabled?: boolean;
  /** 切换该角色主玩状态的回调。 */
  onTogglePrimary?: () => void;
  /** 是否正在读取或检测客户端。 */
  busy: boolean;
  /** 选择该角色并打开其资产。 */
  onOpen: () => void;
  /** 卡片底部的其他档案操作。 */
  children?: ReactNode;
}

/**
 * 计算档案卡片主玩按钮的提示文字，避免嵌套三元表达式。
 * @param primary 是否已为主玩号。
 * @param disabled 是否禁用操作。
 * @param busy 是否处于读取忙碌状态。
 * @returns 清晰的按钮悬停提示文案。
 */
function resolveCardPrimaryTitle(primary: boolean, disabled: boolean, busy: boolean): string {
  if (disabled) {
    return busy ? '读取进行中，请稍后再设为主玩号' : '缺少区服或角色编号，暂无法设为主玩号';
  }
  return primary ? '已设为主玩号（点击取消）' : '设为启动默认主玩号';
}

/**
 * 渲染账号档案卡；缺失的分类与字段不计为零，并通过 memo 隔离父级弹框开关引起的无关重算。
 * @param props 账号快照、当前状态、主玩控制和打开资产的操作。
 * @returns 单个角色档案卡。
 */
export const AccountProfileCard = memo(function AccountProfileCard({
  snapshot,
  collectionIds,
  active,
  primary = false,
  showPrimaryAction = false,
  primaryDisabled = false,
  onTogglePrimary,
  busy,
  onOpen,
  children,
}: AccountProfileCardProps) {
  const souls = snapshot.errors?.souls ? null : snapshot.souls;
  const heroes = snapshot.errors?.heroes ? null : snapshot.heroes;
  const heroesFailed = Boolean(snapshot.errors?.heroes);
  const soulsFailed = Boolean(snapshot.errors?.souls);
  /** collection 与 heroCount 仅随快照或图鉴范围变化重算。 */
  const collection = useMemo(
    () => profileCollection(snapshot, collectionIds),
    [snapshot, collectionIds],
  );
  const collectionFailed = Boolean(snapshot.errors?.collected_hero_ids);
  const collectionLabel = collectionFailed ? '图鉴读取失败' : collection.label;
  const heroCount = useMemo(
    () => (heroes ? splitCharacters(heroes).heroes.length : null),
    [heroes],
  );
  /** enhanced 单遍核验全部御魂的强化等级并累计 +15 数量，避免双遍历大库存。 */
  const enhanced = useMemo(() => {
    if (!souls) return null;
    let count = 0;
    for (const soul of souls) {
      if (typeof soul.strongLevel !== 'number') return null;
      if (soul.strongLevel === 15) count += 1;
    }
    return count;
  }, [souls]);
  /** capturedAt 是有效的读取时间，旧快照可能没有时间。 */
  const capturedAt = snapshot.captured_at ? new Date(snapshot.captured_at) : null;
  /** canRenderPrimary 决定是否渲染主玩号一键按钮；disabledPrimary 防止缺失身份时误操作。 */
  const canRenderPrimary = showPrimaryAction || Boolean(onTogglePrimary);
  const disabledPrimary = primaryDisabled || !onTogglePrimary;
  const primaryTitle = resolveCardPrimaryTitle(primary, disabledPrimary, busy);
  return (
    <article className="profile-card" aria-current={active || undefined}>
      <header className="profile-card-header">
        <ProfileAvatar
          name={snapshot.name}
          avatar_url={snapshot.avatar_url}
          avatar_frame_id={snapshot.avatar_frame_id}
          avatar_frame_item_id={snapshot.avatar_frame_item_id}
        />
        <div className="profile-identity">
          <div className="profile-name">
            <h3>{snapshot.name || '未识别角色'}</h3>
            {active && (
              <Badge tone="brand" className="profile-current">
                当前角色
              </Badge>
            )}
            {canRenderPrimary && (
              <Button
                size="xs"
                variant={primary ? 'primary' : 'secondary'}
                className={`profile-primary-button${primary ? ' is-primary' : ''}`}
                active={primary}
                title={primaryTitle}
                disabled={disabledPrimary}
                onClick={onTogglePrimary}
              >
                {primary ? '★ 主玩号' : '设为主玩号'}
              </Button>
            )}
          </div>
          <p>{formatRoleServer(snapshot.server_id, snapshot.old_server_id)}</p>
          <div className="profile-role-id">
            <span>角色编号</span>
            {snapshot.short_id != null && String(snapshot.short_id) !== '' ? (
              <CopyText value={String(snapshot.short_id)} label="角色编号" />
            ) : (
              <b className="z-num">—</b>
            )}
          </div>
        </div>
      </header>
      <div className="profile-metrics">
        <div>
          <span>累计签到</span>
          <strong>
            {snapshot.signTotal == null
              ? '未读取'
              : `${snapshot.signTotal.toLocaleString('zh-CN')} 天`}
          </strong>
        </div>
        <div>
          <span>风姿度</span>
          <strong>
            {snapshot.gracefulScore == null
              ? '未读取'
              : snapshot.gracefulScore.toLocaleString('zh-CN')}
          </strong>
        </div>
        <div>
          <span>式神数量</span>
          <strong>
            {heroesFailed
              ? '读取失败'
              : heroCount == null
                ? '未读取'
                : heroCount.toLocaleString('zh-CN')}
          </strong>
          <small
            className={
              !collectionFailed && collection.complete ? 'profile-collection-complete' : undefined
            }
            title="非联动式神图鉴"
            aria-label={`非联动式神图鉴：${collectionLabel}`}
          >
            {collectionLabel}
          </small>
        </div>
        <div>
          <span>御魂总数</span>
          <strong>
            {soulsFailed ? '读取失败' : souls ? souls.length.toLocaleString('zh-CN') : '未读取'}
          </strong>
          <small>
            +15 ·{' '}
            {soulsFailed
              ? '读取失败'
              : !souls
                ? '未读取'
                : enhanced == null
                  ? '未知'
                  : enhanced.toLocaleString('zh-CN')}
          </small>
        </div>
      </div>
      <ProfileResources snapshot={snapshot} />
      <footer className="profile-card-footer">
        <div className="profile-details">
          <div>
            <span>最后更新</span>
            <b>
              {capturedAt && !Number.isNaN(capturedAt.getTime())
                ? capturedAt.toLocaleString('zh-CN')
                : '未读取'}
            </b>
          </div>
        </div>
        <div className="profile-card-actions">
          <Button
            size="sm"
            variant="primary"
            className="profile-open"
            disabled={busy}
            onClick={onOpen}
          >
            查看游戏资产 <span aria-hidden="true">→</span>
          </Button>
          {children && <div className="profile-card-secondary-actions">{children}</div>}
        </div>
      </footer>
    </article>
  );
});
