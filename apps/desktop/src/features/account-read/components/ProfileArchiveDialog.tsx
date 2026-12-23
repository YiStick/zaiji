/** @file 收纳角色的历史、对比和删除流程，避免操作菜单被横向轨道裁切。 */
import { Button, ConfirmDialog, Dialog } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { useArchives } from '../hooks/useArchives';
import type { ArchiveRecord } from '../model/archive-model';
import { ArchiveHistory } from './ArchiveHistory';
import { GrowthReview } from './GrowthReview';

/** 同一时间只允许一个角色的一个档案弹框。 */
export type ProfileArchiveAction = 'history' | 'more' | 'compare' | 'delete';

/** 档案操作使用现有历史管理和确认机制。 */
interface ProfileArchiveDialogProps {
  /** 当前角色的显示名称、快照历史及身份状态。 */
  readonly roleName: string;
  readonly records: ArchiveRecord[];
  readonly identified: boolean;
  /** 当前操作类型；更多弹框可以切换到对比或删除。 */
  readonly action: ProfileArchiveAction;
  /** 读取或持久化时锁定删除动作。 */
  readonly busy: boolean;
  /** 关闭或切换同一角色的弹框。 */
  readonly onClose: () => void;
  readonly onAction: (action: ProfileArchiveAction) => void;
  /** 打开历史资产或提交删除。 */
  readonly onView: (snapshot: AccountSnapshot) => void;
  readonly onDelete: () => Promise<boolean>;
  readonly removeHistory: ReturnType<typeof useArchives>['remove'];
}

/** 根据所选操作显示一个弹框。@param props 角色及档案操作。@returns 操作菜单或实际任务。 */
export function ProfileArchiveDialog({
  roleName,
  records,
  identified,
  action,
  busy,
  onClose,
  onAction,
  onView,
  onDelete,
  removeHistory,
}: ProfileArchiveDialogProps) {
  if (action === 'history') {
    return (
      <ArchiveHistory
        name={roleName}
        records={records}
        remove={removeHistory}
        close={onClose}
        busy={busy}
        view={onView}
      />
    );
  }
  if (action === 'compare') {
    return <GrowthReview name={roleName} records={records} close={onClose} />;
  }
  if (action === 'delete') {
    return (
      <ConfirmDialog
        open
        title="删除整个角色档案？"
        description={`将删除“${roleName}”的角色卡及全部 ${records.length} 份本地历史快照，包括快照中的式神、御魂和资源数据。此操作不可恢复。`}
        confirmLabel="确认删除"
        pendingLabel="正在删除…"
        errorMessage="删除失败，请重试。"
        onClose={onClose}
        onConfirm={onDelete}
      />
    );
  }
  return (
    <Dialog open title={`${roleName} · 档案操作`} closeLabel="关闭" onClose={onClose}>
      <div className="profile-more-actions">
        <Button
          size="sm"
          variant="secondary"
          className="outline"
          disabled={!identified}
          onClick={() => onAction('compare')}
        >
          对比历史快照
        </Button>
        <Button
          size="sm"
          variant="danger"
          className="outline archive-delete"
          disabled={busy}
          onClick={() => onAction('delete')}
        >
          删除档案
        </Button>
      </div>
    </Dialog>
  );
}
