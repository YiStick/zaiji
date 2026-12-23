/** @file 以弹框查看和批量管理单个角色的历史记录。 */
import { useState } from 'react';
import { Button, Checkbox, ConfirmDialog } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { splitCharacters } from '../../characters/characters';
import type { ArchiveRecord } from '../model/archive-model';
import { ArchiveDialog } from './ArchiveDialog';

/** ArchiveHistory 的输入与交互契约，各字段保留业务说明。 */
interface ArchiveHistoryProps {
  /** 当前角色名称。 */
  name: string;
  /** 同一角色的已保存快照。 */
  records: ArchiveRecord[];
  /** 删除所选记录的持久化操作。 */
  remove: (ids: string[]) => Promise<boolean>;
  /** 关闭弹框的方法。 */
  close: () => void;
  /** 打开某一次读取的完整资产。 */
  view: (snapshot: AccountSnapshot) => void;
  /** 保存或读取进行时禁止修改记录。 */
  busy: boolean;
}

/**
 * 展示角色历史并提供查看和删除操作。
 * @param props 角色名称、记录、删除及关闭操作。
 * @returns 历史记录弹框。
 */
export function ArchiveHistory({ name, records, remove, close, view, busy }: ArchiveHistoryProps) {
  /** sorted 从新到旧排列；selected 为待删除的历史编号。 */
  const sorted = [...records].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const [selected, setSelected] = useState<string[]>([]);
  /** deletion 是等待确认的历史记录编号。 */
  const [deletion, setDeletion] = useState<string[] | null>(null);
  /** deletable 排除最新一条，避免误删当前档案。 */
  const deletable = sorted.slice(1).map((record) => record.id);
  /**
   * 删除已确认的历史，持久化成功后才清空勾选；失败时保留待处理记录。
   * @returns 是否成功删除，供确认弹框决定关闭或显示错误。
   */
  async function confirmDeletion(): Promise<boolean> {
    if (!deletion) return false;
    /** success 是存储层返回的删除结果，不能将提交操作视为删除成功。 */
    const success = await remove(deletion);
    if (success) setSelected([]);
    return success;
  }
  return (
    <ArchiveDialog title={name} caption="角色历史" close={close}>
      <div className="history-toolbar">
        <span>共 {sorted.length} 份历史记录</span>
        <div>
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            disabled={busy || !deletable.length}
            onClick={() => setSelected(selected.length === deletable.length ? [] : deletable)}
          >
            全选历史
          </Button>
          <Button
            size="sm"
            variant="danger"
            className="outline archive-delete"
            disabled={busy || !selected.length}
            onClick={() => setDeletion(selected)}
          >
            删除 {selected.length} 份
          </Button>
        </div>
      </div>
      <div className="history-records">
        {sorted.length ? (
          sorted.map((record, index) => {
            /** snapshot 和 heroCount 为当前记录与已验证的式神实例数。 */
            const snapshot = record.snapshot;
            const heroCount = snapshot.heroes
              ? splitCharacters(snapshot.heroes).heroes.length
              : null;
            return (
              <div className="history-record" key={record.id}>
                <Checkbox
                  ariaLabel={`选择 ${new Date(record.savedAt).toLocaleString('zh-CN')} 的记录`}
                  checked={selected.includes(record.id)}
                  disabled={busy || index === 0}
                  onChange={(checked) =>
                    setSelected((previous) =>
                      checked
                        ? [...previous, record.id]
                        : previous.filter((id) => id !== record.id),
                    )
                  }
                />
                <div className="history-record-info">
                  <strong>
                    {new Date(snapshot.captured_at || record.savedAt).toLocaleString('zh-CN')}
                  </strong>
                  <span>
                    式神 {heroCount?.toLocaleString('zh-CN') ?? '未读取'} · 御魂{' '}
                    {snapshot.souls?.length.toLocaleString('zh-CN') ?? '未读取'}
                    {index === 0 ? ' · 最新' : ''}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="outline"
                  disabled={busy}
                  onClick={() => view(snapshot)}
                >
                  查看
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="outline archive-delete"
                  disabled={busy || index === 0}
                  onClick={() => setDeletion([record.id])}
                >
                  删除
                </Button>
              </div>
            );
          })
        ) : (
          <p>暂无已保存的历史记录。</p>
        )}
      </div>
      <p className="archive-dialog-note">
        最新记录在这里保留；如需删除整个角色，可使用卡片中的“删除档案”。
      </p>
      <ConfirmDialog
        open={Boolean(deletion)}
        title="删除历史记录？"
        description={
          deletion
            ? `将删除“${name}”选中的 ${deletion.length} 份本地历史快照，快照内的资产数据也会一并删除。此操作不可恢复。`
            : ''
        }
        confirmLabel="确认删除"
        pendingLabel="正在删除…"
        errorMessage="删除失败，请重试。"
        onClose={() => setDeletion(null)}
        onConfirm={confirmDeletion}
      />
    </ArchiveDialog>
  );
}
