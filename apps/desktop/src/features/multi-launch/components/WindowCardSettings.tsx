/** @file 集中编辑单个窗口的账号、标题、尺寸和自定义坐标（编辑期间零外层重绘，点保存统一提交）。 */
import { useId, useState } from 'react';
import { Button, Dialog, Input } from '@zaiji/ui';
import {
  applyGeometryFieldDraft,
  resolveWindowSettingsCommit,
  type GeometryDrafts,
  type GeometryFieldKey,
} from '../model/window-settings-draft';
import { isAutomaticWindowTitle } from '../model/window-title';
import { AccountBinding } from './AccountBinding';
import type { MultiWindowCardProps } from './multi-window-card-types';
import { WindowGeometryFields } from './WindowGeometryFields';

/** 弹框由所属卡片打开，复用窗口配置和操作。 */
interface WindowCardSettingsProps extends MultiWindowCardProps {
  /** 当前窗口的有效标题。 */
  readonly title: string;
  /** 关闭设置，返回同一张窗口卡片。 */
  readonly onDismiss: () => void;
}

/** 展示单窗设置：宽高、坐标与标题先写入本地草稿，点击保存或调整尺寸时一次性规整提交。 */
export function WindowCardSettings({
  profile,
  title,
  running,
  busy,
  resizing,
  fixedRatio,
  custom,
  accountController,
  profiles,
  onUpdate,
  onResize,
  onDismiss,
}: WindowCardSettingsProps) {
  const helpId = useId();
  const [requested, setRequested] = useState(false);
  const [titleDraft, setTitleDraft] = useState<string | undefined>(undefined);
  const [drafts, setDrafts] = useState<GeometryDrafts>({});
  const [editedAxis, setEditedAxis] = useState<'width' | 'height' | null>(null);
  const { accounts, loaded, busy: accountsBusy, error, message, identify } = accountController;

  function handleChangeField(key: GeometryFieldKey, raw: string): void {
    if (key === 'width' || key === 'height') setEditedAxis(key);
    setDrafts((previous) => applyGeometryFieldDraft(previous, key, raw, fixedRatio));
  }

  /** 点击「保存」：一次性提交所有有效变更并关闭设置弹框。 */
  function handleSave(): void {
    const { change, hasChange } = resolveWindowSettingsCommit({
      profile,
      drafts,
      titleDraft,
      editedAxis,
      fixedRatio,
      custom,
      enforce16x9: false,
    });
    if (hasChange) onUpdate(change);
    onDismiss();
  }

  /** 点击「保存并调整窗口尺寸」：先规整提交配置，再立刻调整正在运行的游戏窗口。 */
  function handleApplyResize(): void {
    const { change, hasChange, resizedSize } = resolveWindowSettingsCommit({
      profile,
      drafts,
      titleDraft,
      editedAxis,
      fixedRatio,
      custom,
      enforce16x9: true,
    });
    if (hasChange) onUpdate(change);
    onDismiss();
    if (resizedSize) onResize(resizedSize);
    else onResize();
  }

  const displayedTitle = titleDraft ?? (isAutomaticWindowTitle(profile.title) ? '' : profile.title);

  return (
    <Dialog
      open
      title={`窗口设置 · ${title}`}
      size="md"
      closeLabel="关闭"
      className="multi-window-settings"
      bodyClassName="detail-dialog-body"
      onClose={onDismiss}
      footer={
        <>
          <Button
            variant={running ? 'secondary' : 'primary'}
            size="sm"
            disabled={busy}
            onClick={handleSave}
          >
            保存
          </Button>
          {running && (
            <Button
              variant="primary"
              size="sm"
              disabled={busy || resizing}
              onClick={handleApplyResize}
            >
              保存并调整窗口尺寸
            </Button>
          )}
        </>
      }
    >
      <AccountBinding
        profile={profile}
        profiles={profiles}
        accounts={accounts}
        disabled={busy || accountsBusy || !loaded || running === undefined}
        running={running === true}
        onBind={(accountId) => {
          if (profile.accountId !== accountId) {
            if (accountId) setTitleDraft('');
            onUpdate({ accountId, ...(accountId ? { title: '' } : {}) });
          }
        }}
        onIdentify={() => {
          if (!profile.accountId) return;
          setRequested(true);
          void identify(profile.id, profile.accountId);
        }}
      />
      {requested && (accountsBusy || error || message) && (
        <p role={error && !accountsBusy ? 'alert' : 'status'} className="multi-account-result">
          {accountsBusy ? '正在核对角色…' : error || message}
        </p>
      )}
      <fieldset className="multi-card-fields" disabled={busy}>
        <div className="multi-title">
          <label>
            自定义窗口标题
            <Input
              controlSize="sm"
              maxLength={100}
              value={displayedTitle}
              placeholder={title}
              onChange={(event) => setTitleDraft(event.target.value)}
            />
          </label>
          <small className="multi-title-note">留空时使用自动标题。</small>
        </div>
        <WindowGeometryFields
          profile={profile}
          fixedRatio={fixedRatio}
          custom={custom}
          helpId={helpId}
          drafts={drafts}
          onChangeField={handleChangeField}
        />
      </fieldset>
      <p id={helpId} className="multi-size-note">
        {running
          ? '修改后点击“保存”更新配置，点击“保存并调整窗口尺寸”应用到当前游戏。'
          : '修改后点击“保存”生效，启动窗口时自动应用以上宽高。'}
      </p>
    </Dialog>
  );
}
