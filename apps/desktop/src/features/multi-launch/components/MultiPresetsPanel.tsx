/** @file 顶栏第 4 张“多开方案”设置卡片及统一管理弹框，支持切换、置顶、新建、另存为、重命名与删除。 */
import { useState } from 'react';
import { Badge, Button, ConfirmDialog } from '@zaiji/ui';
import { useMultiPresets } from '../hooks/useMultiPresets';
import { presetModeLabel, sortedPresets } from '../model/preset-helpers';
import type { MultiPreset } from '../model/preset-types';
import { MultiSetupDialog } from './MultiSetupDialog';
import { PresetDialog, type PresetDialogMode } from './PresetDialog';
import '../styles/multi-presets.css';

/** MultiPresetsPanel 的输入契约。 */
interface MultiPresetsPanelProps {
  /** 常驻页面当前是否可见。 */
  readonly active: boolean;
  /** 启动或排列忙碌时锁定方案切换与结构编辑。 */
  readonly busy: boolean;
}

/** 渲染顶栏多开方案入口与管理弹框；编辑实时自动保存，切换不关闭已运行窗口。
 * @param props 页面激活态与忙碌标记。
 * @returns 与游戏目录、声音画面、账号档案等高统一的顶栏设置卡片。
 */
export function MultiPresetsPanel({ active, busy }: MultiPresetsPanelProps) {
  /** 订阅方案仓库以与工作台保持实时同步。 */
  const {
    presets,
    activePreset,
    selectPreset,
    createPreset,
    duplicatePreset,
    renamePreset,
    togglePinned,
    deletePreset,
  } = useMultiPresets();
  /** dialogState 记录正在编辑的目标方案与弹框模式。 */
  const [dialogState, setDialogState] = useState<{
    readonly mode: PresetDialogMode;
    readonly target: MultiPreset;
  } | null>(null);
  const [deleting, setDeleting] = useState<MultiPreset | null>(null);
  const ordered = sortedPresets(presets);
  const canCreate = presets.length < 20;
  const canDelete = presets.length > 1;
  const summary = `${activePreset.name} · ${activePreset.profiles.length} 窗 · ${presetModeLabel(activePreset.layout.mode)}`;
  const status = activePreset.pinned ? '常用' : `共 ${presets.length} 套`;

  /** 提交新建、另存为或重命名表单。@param values 表单字段。@returns 错误原因或空串。 */
  function handleSubmit(values: {
    readonly name: string;
    readonly description: string;
    readonly windowCount: number;
  }): string {
    if (!dialogState) return '';
    try {
      if (dialogState.mode === 'create') {
        createPreset({
          name: values.name,
          description: values.description || undefined,
          windowCount: values.windowCount,
        });
      } else if (dialogState.mode === 'duplicate') {
        duplicatePreset(dialogState.target.id, values.name, values.description);
      } else {
        renamePreset(dialogState.target.id, values.name, values.description);
      }
      return '';
    } catch (reason) {
      return reason instanceof Error ? reason.message : String(reason);
    }
  }

  return (
    <MultiSetupDialog title="多开方案" summary={summary} status={status} active={active} wide>
      <div className="multi-presets-manager">
        <div className="multi-presets-header">
          <p className="multi-presets-summary">
            共 {presets.length} / 20 套方案 · 点击方案即切换 · 编辑自动保存 · 切换不关闭已运行窗口
          </p>
          <div className="multi-presets-top-actions">
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !canCreate}
              title={canCreate ? '创建一套新的多开方案' : '最多可保存 20 套方案'}
              onClick={() => setDialogState({ mode: 'create', target: activePreset })}
            >
              新建方案
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !canCreate}
              title={
                canCreate
                  ? '复制当前方案为新方案（保留备注与稳定窗口标识）'
                  : '最多可保存 20 套方案'
              }
              onClick={() => setDialogState({ mode: 'duplicate', target: activePreset })}
            >
              另存为
            </Button>
          </div>
        </div>
        <ul className="multi-presets-list" aria-label="全部多开方案">
          {ordered.map((preset) => {
            const isActive = preset.id === activePreset.id;
            const canSelectRow = !isActive && !busy;
            return (
              <li
                key={preset.id}
                className={`multi-preset-row${isActive ? ' is-active' : canSelectRow ? ' is-selectable' : ''}`}
                data-active={isActive || undefined}
                aria-current={isActive ? 'true' : undefined}
                title={canSelectRow ? '点击切换到该方案' : undefined}
                onClick={() => {
                  if (canSelectRow) selectPreset(preset.id);
                }}
              >
                <div
                  className="multi-preset-row-info"
                  role={canSelectRow ? 'button' : undefined}
                  tabIndex={canSelectRow ? 0 : undefined}
                  aria-label={canSelectRow ? `切换到方案 ${preset.name}` : undefined}
                  onKeyDown={(event) => {
                    if (!canSelectRow) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selectPreset(preset.id);
                    }
                  }}
                >
                  <div className="multi-preset-row-title">
                    <strong>{preset.name}</strong>
                    {isActive && <Badge tone="brand">当前生效</Badge>}
                    {preset.pinned && <Badge tone="neutral">常用</Badge>}
                  </div>
                  <span className="multi-preset-row-meta">
                    {preset.profiles.length} 窗 · {presetModeLabel(preset.layout.mode)}
                  </span>
                  {preset.description && (
                    <p className="multi-preset-row-desc">{preset.description}</p>
                  )}
                </div>
                <div
                  className="multi-preset-row-actions"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    aria-pressed={preset.pinned}
                    onClick={() => togglePinned(preset.id)}
                  >
                    {preset.pinned ? '取消置顶' : '置顶常用'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setDialogState({ mode: 'rename', target: preset })}
                  >
                    重命名
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || !canDelete}
                    title={canDelete ? '删除该方案（保留账号与实例目录）' : '至少保留 1 套方案'}
                    onClick={() => setDeleting(preset)}
                  >
                    删除
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {dialogState && (
        <PresetDialog
          mode={dialogState.mode}
          initialName={
            dialogState.mode === 'create'
              ? `方案 ${presets.length + 1}`
              : dialogState.mode === 'duplicate'
                ? `${dialogState.target.name} 副本`
                : dialogState.target.name
          }
          initialDescription={
            dialogState.mode === 'create' ? '' : (dialogState.target.description ?? '')
          }
          onClose={() => setDialogState(null)}
          onSubmit={handleSubmit}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open
          title="删除多开方案？"
          description={`将删除方案「${deleting.name}」。正在运行的游戏窗口、账号档案与实例目录均会保留。`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => deletePreset(deleting.id)}
        />
      )}
    </MultiSetupDialog>
  );
}
