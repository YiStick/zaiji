/** @file 设置本机每个角色的快照保存数量并确认清理旧记录。 */
import { useEffect, useState } from 'react';
import { Button, ConfirmDialog, Input, NoticeBanner, RadioGroup, SectionHeader } from '@zaiji/ui';
import {
  excessArchiveIds,
  validArchiveLimit,
  type ArchiveController,
} from '../account-read/archives';

/** ArchiveSettings 的输入与交互契约，各字段保留业务说明。 */
interface ArchiveSettingsProps {
  /** 共享的档案数据、保存状态和设置操作。 */
  readonly archive: ArchiveController;
  /** 正在检测或读取账号时暂不变更上限。 */
  readonly busy: boolean;
  /** 是否嵌入在「数据与存储」父级分区内（省略外层 section 与主标题）。 */
  readonly embedded?: boolean;
}

/**
 * 展示并保存快照数量设置。
 * @param props 本地档案状态、读取状态与可选嵌入模式。
 * @returns 快照保存设置面板。
 */
export function ArchiveSettings({ archive, busy, embedded = false }: ArchiveSettingsProps) {
  /** unlimited 和 input 为用户尚未提交的设置。 */
  const [unlimited, setUnlimited] = useState(archive.limit === null);
  const [input, setInput] = useState(archive.limit?.toString() ?? '10');
  /** confirmation 暂存已确认输入但尚需用户确认清理的上限。 */
  const [confirmation, setConfirmation] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  /** 初始化同步完成后才能操作，避免异步设置覆盖用户输入。 */
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    if (!archive.settingsReady) return;
    setUnlimited(archive.limit === null);
    setInput(archive.limit?.toString() ?? '10');
    setSynced(true);
  }, [archive.limit, archive.settingsReady]);
  /** next 是校验后的上限；count 是保存后需要清理的已有记录数。 */
  const next = unlimited ? null : Number(input);
  const valid = unlimited || (/^[1-9]\d*$/.test(input) && validArchiveLimit(next));
  const count = valid ? excessArchiveIds(archive.records, next).length : 0;
  /**
   * 保存设置；已有数据需要删除时先打开确认弹框。
   * @returns 保存完成后的任务。
   */
  async function save(): Promise<void> {
    if (!valid || !archive.settingsReady || !synced || busy || archive.pending) return;
    if (count && next !== null) {
      setConfirmation(next);
      return;
    }
    if (await archive.changeLimit(next)) setMessage('快照设置已保存。');
  }
  const content = (
    <>
      {embedded ? (
        <div className="settings-sub-header">
          <h3 className="settings-sub-title">历史快照上限</h3>
          <p className="settings-sub-desc">
            账号读取成功后自动保存到本机；每个角色分别计算保存份数。
          </p>
        </div>
      ) : (
        <SectionHeader
          id="archive-settings-title"
          title="数据快照"
          description="账号读取成功后自动保存到本机；每个角色分别计算保存份数。"
        />
      )}
      <fieldset disabled={busy || archive.pending > 0 || !archive.settingsReady || !synced}>
        <legend>每个角色的快照上限</legend>
        <RadioGroup<'unlimited' | 'limited'>
          ariaLabel="每个角色的快照上限"
          direction="vertical"
          disabled={busy || archive.pending > 0 || !archive.settingsReady || !synced}
          value={unlimited ? 'unlimited' : 'limited'}
          onChange={(mode) => {
            setUnlimited(mode === 'unlimited');
            setMessage('');
          }}
          options={[
            { value: 'unlimited', label: '不限制（默认）' },
            { value: 'limited', label: '最多保留' },
          ]}
        />
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
          <Input
            controlSize="sm"
            className="archive-limit-input"
            aria-label="每个角色最多保留的快照份数"
            type="number"
            min={1}
            step={1}
            disabled={unlimited}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setMessage('');
            }}
          />
          <span>份</span>
        </div>
      </fieldset>
      <p>
        设定上限后，新快照保存成功时会自动移除该角色最早的超额记录；设为 1 份时无法对比两次记录。
      </p>
      {!valid && <NoticeBanner tone="danger">请输入大于 0 的整数。</NoticeBanner>}
      {archive.error && <NoticeBanner tone="danger">{archive.error}</NoticeBanner>}
      <Button
        size="sm"
        variant="primary"
        disabled={!valid || busy || archive.pending > 0 || !archive.settingsReady || !synced}
        onClick={() => void save()}
      >
        保存快照设置
      </Button>
      {message && (
        <span className="archive-settings-status" role="status">
          {message}
        </span>
      )}
      <ConfirmDialog
        open={confirmation !== null}
        title="保存上限并清理旧快照？"
        description={
          confirmation !== null
            ? `每个角色最多保留 ${confirmation} 份，将删除当前超出的 ${count} 份最早的本地快照。删除后无法恢复。`
            : undefined
        }
        confirmLabel="确认删除"
        onClose={() => setConfirmation(null)}
        onConfirm={async () => {
          if (confirmation === null) return true;
          /** success 标记设置及清理是否一同提交。 */
          const success = await archive.changeLimit(confirmation);
          if (success) setMessage('快照设置已保存。');
          return success;
        }}
      />
    </>
  );

  if (embedded) {
    return <div className="archive-settings">{content}</div>;
  }

  return (
    <section
      className="panel settings-section archive-settings"
      aria-labelledby="archive-settings-title"
    >
      {content}
    </section>
  );
}
