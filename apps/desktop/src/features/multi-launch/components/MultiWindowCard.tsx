/** @file 展示一个多开窗口的状态、画面尺寸（运行中自动同步实测尺寸）与单窗口操作。 */
import { useState } from 'react';
import { Button, Checkbox } from '@zaiji/ui';
import { windowTitle } from '../model/window-title';
import { DeleteWindowButton } from './DeleteWindowButton';
import { WindowCardSettings } from './WindowCardSettings';
import type { MultiWindowCardProps } from './multi-window-card-types';

/** 渲染统一层级的窗口配置卡片。
 * @param props 当前窗口配置、进程状态、实测几何和操作回调。
 * @returns 可编辑的窗口卡片。
 */
export function MultiWindowCard(props: MultiWindowCardProps) {
  /** 卡片和单窗设置使用同一个配置，弹框关闭后不占列表空间。 */
  const {
    profile,
    index,
    running,
    geometry,
    busy,
    accountController,
    onSelect,
    onStart,
    onClose,
    onRemove,
    plannedSize,
    previewFocused = false,
    onFocusPreview,
  } = props;
  /** editing 控制单窗设置弹框，仅打开当前窗口的字段。 */
  const [editing, setEditing] = useState(false);
  /** 账号列表需等共享控制器加载后才判断绑定是否存在。 */
  const { accounts, loaded } = accountController;
  /** title 与游戏窗口和排列预览保持一致。 */
  const title = windowTitle(profile, index, accounts);
  /** account 和 mode 描述启动方式，不在卡片重复显示角色名。 */
  const account = accounts.find((item) => item.id === profile.accountId);
  const mode = profile.accountId
    ? account || !loaded
      ? '已绑定账号'
      : '账号档案不可用'
    : '常规启动';
  /** liveGeometry 仅在窗口运行中生效；与设定尺寸不同或最大化时实时同步到卡片。 */
  const liveGeometry = running ? geometry : undefined;
  const isMaximized = Boolean(liveGeometry?.maximized);
  const hasSizeDrift = Boolean(
    liveGeometry &&
    (liveGeometry.client_width !== profile.width || liveGeometry.client_height !== profile.height),
  );
  const showLiveDiff = Boolean(liveGeometry && (isMaximized || hasSizeDrift));
  const showAutofitSize = Boolean(
    !showLiveDiff &&
    plannedSize &&
    (plannedSize.width !== profile.width || plannedSize.height !== profile.height),
  );
  /** 运行状态未知时也不能删除，避免误删仍在启动的窗口。 */
  const deleteHint = running
    ? '请先关闭窗口再删除'
    : running === undefined
      ? '正在确认窗口状态'
      : busy
        ? '操作进行中，请稍候'
        : '删除窗口';
  return (
    <article
      className={`multi-card${profile.selected ? ' is-selected' : ''}${previewFocused ? ' is-preview-focused' : ''}`}
      data-preview-focused={previewFocused || undefined}
      aria-label={title}
      onClick={(event) => {
        if (!profile.selected || !onFocusPreview) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest('button, input, label, a, [role="dialog"]')) return;
        onFocusPreview();
      }}
    >
      <header className="multi-card-heading">
        <Checkbox
          className="multi-card-check"
          ariaLabel="参与批量操作"
          title="参与批量操作"
          checked={profile.selected}
          disabled={busy}
          onChange={onSelect}
        />
        <div className="multi-card-identity">
          <h3 title={title}>{title}</h3>
        </div>
        <DeleteWindowButton
          disabled={busy || running !== false}
          hint={deleteHint}
          onClick={onRemove}
        />
      </header>
      <div className="multi-card-overview">
        <span className={`multi-state${running ? ' is-running' : ''}`}>
          {running === undefined ? '状态未确认' : running ? '进程运行中' : '未运行'}
        </span>
        {showLiveDiff && liveGeometry ? (
          <strong
            className={`multi-card-size${isMaximized ? ' is-maximized' : ' is-drifted'}`}
            title={
              isMaximized
                ? `当前已最大化（实测 ${liveGeometry.client_width} × ${liveGeometry.client_height}），设定 ${profile.width} × ${profile.height}`
                : `当前实测 ${liveGeometry.client_width} × ${liveGeometry.client_height}，设定 ${profile.width} × ${profile.height}`
            }
          >
            {isMaximized ? '最大化' : '实测'} {liveGeometry.client_width} ×{' '}
            {liveGeometry.client_height}
          </strong>
        ) : showAutofitSize && plannedSize ? (
          <strong
            className="multi-card-size is-drifted"
            title={`自适应网格计划尺寸 ${plannedSize.width} × ${plannedSize.height}，原设定 ${profile.width} × ${profile.height}`}
          >
            自适应 {plannedSize.width} × {plannedSize.height}
          </strong>
        ) : (
          <strong
            className="multi-card-size"
            title={liveGeometry ? '实测窗口尺寸与设定一致' : '设定窗口尺寸'}
          >
            {profile.width} × {profile.height}
          </strong>
        )}
        <span title={account?.label}>{mode}</span>
      </div>
      {showLiveDiff && liveGeometry && (
        <p className="multi-card-size-meta">
          {isMaximized
            ? `已最大化 · 设定 ${profile.width} × ${profile.height}`
            : `设定 ${profile.width} × ${profile.height} · 与实测不同`}
        </p>
      )}
      {showAutofitSize && plannedSize && (
        <p className="multi-card-size-meta">
          原设定 {profile.width} × {profile.height} · 切回均分/紧凑自动恢复
        </p>
      )}
      <footer className="multi-card-actions">
        <Button
          variant={running ? 'secondary' : 'primary'}
          size="sm"
          disabled={busy}
          onClick={running ? onClose : onStart}
        >
          {running ? '关闭窗口' : '启动窗口'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
        >
          窗口设置
        </Button>
      </footer>
      {editing && (
        <WindowCardSettings {...props} title={title} onDismiss={() => setEditing(false)} />
      )}
    </article>
  );
}
