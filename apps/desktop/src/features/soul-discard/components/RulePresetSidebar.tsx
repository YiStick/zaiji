/** @file 御魂规则左侧练度档位侧栏：展示高/中/低三档与自定义方案，支持一键复制当前档位新建。 */
import { useState } from 'react';
import { Button, ConfirmDialog, Input } from '@zaiji/ui';
import type { SoulRulePreset } from '../model/rule-preset-types';
import { summarizePresetPolicy } from './rule-ui-format';

/** RulePresetSidebar 的输入与交互契约。 */
interface RulePresetSidebarProps {
  readonly presets: readonly SoulRulePreset[];
  readonly activeId: string;
  readonly busy: boolean;
  readonly onSelect: (id: string) => void;
  readonly onCreateFromActive: () => void;
  readonly onDuplicate: (id: string) => void;
  readonly onRename: (id: string, name: string) => Promise<boolean>;
  readonly onDelete: (id: string) => Promise<boolean>;
}

/**
 * 渲染左侧练度档位列表，区分内置三档与自定义方案，并提供重命名、删除及底部新建入口。
 * @param props 方案列表、当前启用编号与增删改回调。
 * @returns 左侧档位侧栏。
 */
export function RulePresetSidebar({
  presets,
  activeId,
  busy,
  onSelect,
  onCreateFromActive,
  onDuplicate,
  onRename,
  onDelete,
}: RulePresetSidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SoulRulePreset | null>(null);

  /** 提交行内重命名。@param id 目标方案编号。@returns 提交任务。 */
  async function submitRename(id: string): Promise<void> {
    const clean = renameText.trim();
    if (!clean) return;
    const ok = await onRename(id, clean);
    if (ok) setRenamingId(null);
  }

  return (
    <>
      <aside className="discard-panel rule-sidebar" aria-label="御魂规则方案列表">
        <h3 className="section-title">练度档位规则</h3>
        {presets.map((preset) => {
          const isActive = preset.id === activeId;
          const isRenaming = renamingId === preset.id;
          return (
            <div key={preset.id} className={`rule-preset-item${isActive ? ' active' : ''}`}>
              {isRenaming ? (
                <div className="discard-actions">
                  <Input
                    controlSize="sm"
                    type="text"
                    aria-label="方案新名称"
                    value={renameText}
                    onChange={(event) => setRenameText(event.target.value)}
                  />
                  <Button
                    size="xs"
                    variant="primary"
                    className="primary"
                    disabled={busy || !renameText.trim()}
                    onClick={() => void submitRename(preset.id)}
                  >
                    确定
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    className="outline"
                    onClick={() => setRenamingId(null)}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <Button
                  size="auto"
                  variant="ghost"
                  className="rule-preset-select"
                  active={isActive}
                  onClick={() => onSelect(preset.id)}
                >
                  <div className="rule-preset-title-row">
                    <strong>{preset.name}</strong>
                    {isActive ? (
                      <span className="rule-preset-badge rule-preset-badge--active">当前启用</span>
                    ) : !preset.builtin ? (
                      <span className="rule-preset-badge">自定义</span>
                    ) : null}
                  </div>
                  <span className="rule-preset-summary">{summarizePresetPolicy(preset)}</span>
                </Button>
              )}

              {!isRenaming && (
                <div className="rule-preset-ops">
                  <Button
                    size="xs"
                    variant="secondary"
                    className="rule-mini-btn"
                    disabled={busy}
                    onClick={() => onDuplicate(preset.id)}
                  >
                    复制
                  </Button>
                  {!preset.builtin && (
                    <>
                      <Button
                        size="xs"
                        variant="secondary"
                        className="rule-mini-btn"
                        disabled={busy}
                        onClick={() => {
                          setRenamingId(preset.id);
                          setRenameText(preset.name);
                        }}
                      >
                        重命名
                      </Button>
                      <Button
                        size="xs"
                        variant="danger"
                        className="rule-mini-btn rule-mini-btn--danger"
                        disabled={busy}
                        onClick={() => setPendingDelete(preset)}
                      >
                        删除
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <Button
          size="sm"
          variant="secondary"
          className="outline rule-sidebar-create"
          disabled={busy}
          onClick={onCreateFromActive}
        >
          + 复制当前档位新建
        </Button>
      </aside>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete ? `删除方案「${pendingDelete.name}」` : ''}
        description="删除自定义御魂规则方案后不可恢复，若为当前方案将自动回退默认中练度档位。"
        confirmLabel="确认删除"
        pendingLabel="正在删除…"
        errorMessage="删除方案失败，请重试。"
        onClose={() => setPendingDelete(null)}
        onConfirm={() => (pendingDelete ? onDelete(pendingDelete.id) : false)}
      />
    </>
  );
}
